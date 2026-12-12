// Read-only evidence collection for the NoSQL course defense.
// No seed, DEL, FLUSH*, CREATE, SET, MERGE or database writes are performed.
import { writeFileSync } from 'node:fs';
import mongoose from 'mongoose';
import neo4j from 'neo4j-driver';
import { connectDatabases, closeDatabases, redis, neo4jDriver } from '../config/database.js';

const maxExamples = 8;
const issues = [];
const warnings = [];
const check = (condition, code, detail) => {
  if (!condition) issues.push({ code, detail });
};
const warn = (condition, code, detail) => {
  if (!condition) warnings.push({ code, detail });
};
const str = value => value == null ? '' : String(value);
const first = values => values.slice(0, maxExamples);
const msNow = () => new Date().toISOString();

async function redisScanCount(pattern) {
  let cursor = '0';
  let count = 0;
  let loops = 0;
  do {
    const result = await redis.scan(cursor, { MATCH: pattern, COUNT: 100 });
    cursor = str(result.cursor);
    count += result.keys.length;
    loops += 1;
    if (loops > 10000) throw new Error('Redis SCAN safety limit reached');
  } while (cursor !== '0');
  return count;
}

async function mongoEvidence() {
  const db = mongoose.connection.db;
  const [foods, categories, orders, receipts, sessions] = await Promise.all([
    db.collection('foods').find({}, { projection: { name: 1, category: 1, price: 1, soldCount: 1 } }).toArray(),
    db.collection('categories').find({}, { projection: { name: 1 } }).toArray(),
    db.collection('orders').find({}, { projection: { customer: 1, items: 1, subtotal: 1, discountAmount: 1, totalAmount: 1, paymentStatus: 1, paymentReceipt: 1 } }).toArray(),
    db.collection('paymentreceipts').find({}, { projection: { scopeType: 1, scopeId: 1 } }).toArray(),
    db.collection('tablesessions').find({}, { projection: { table: 1, status: 1 } }).toArray()
  ]);
  const categoryIds = new Set(categories.map(c => str(c._id)));
  const foodIds = new Set(foods.map(f => str(f._id)));
  const invalidFoods = foods.filter(f => !categoryIds.has(str(f.category)) || !Number.isFinite(f.price) || f.price < 0);
  const invalidOrders = [];
  const missingFoodReferences = [];
  for (const order of orders) {
    if (!Array.isArray(order.items) || !order.items.length) {
      invalidOrders.push(str(order._id));
      continue;
    }
    const subtotal = order.items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0);
    const calculated = subtotal - Number(order.discountAmount || 0);
    if (!order.items.every(item => item.name && item.quantity >= 1 && item.price >= 0) ||
        Math.abs(subtotal - Number(order.subtotal)) > 0.01 ||
        Math.abs(calculated - Number(order.totalAmount)) > 0.01) {
      invalidOrders.push(str(order._id));
    }
    for (const item of order.items) if (!foodIds.has(str(item.food))) {
      missingFoodReferences.push({ orderId: str(order._id), foodId: str(item.food) });
    }
  }
  const sessionCount = new Map();
  for (const session of sessions.filter(s => s.status === 'active')) {
    const id = str(session.table);
    sessionCount.set(id, (sessionCount.get(id) || 0) + 1);
  }
  const duplicateActiveTables = [...sessionCount].filter(([, count]) => count > 1).map(([id, count]) => ({ tableId: id, count }));
  const receiptScopes = receipts.map(r => str(r.scopeType) + ':' + str(r.scopeId));
  const duplicateReceipts = receiptScopes.filter((scope, index) => scope !== ':' && receiptScopes.indexOf(scope) !== index);
  check(invalidFoods.length === 0, 'MONGO_FOOD_CATEGORY_OR_PRICE', first(invalidFoods.map(f => str(f._id))));
  check(invalidOrders.length === 0, 'MONGO_ORDER_SNAPSHOT_TOTAL', first(invalidOrders));
  check(missingFoodReferences.length === 0, 'MONGO_ORDER_FOOD_REFERENCE', first(missingFoodReferences));
  check(duplicateActiveTables.length === 0, 'MONGO_DUPLICATE_ACTIVE_TABLE', first(duplicateActiveTables));
  check(duplicateReceipts.length === 0, 'MONGO_DUPLICATE_RECEIPT_SCOPE', first(duplicateReceipts));
  return {
    database: db.databaseName,
    collections: (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name).sort(),
    counts: { foods: foods.length, categories: categories.length, orders: orders.length, paymentreceipts: receipts.length, tablesessions: sessions.length },
    checks: { invalidFoods: invalidFoods.length, invalidOrders: invalidOrders.length, missingFoodReferences: missingFoodReferences.length, duplicateActiveTables: duplicateActiveTables.length, duplicateReceipts: duplicateReceipts.length },
    _foods: foods, _orders: orders
  };
}

async function redisEvidence(mongo) {
  const keys = ['menu:categories', 'leaderboard:foods'];
  const details = {};
  for (const key of keys) {
    details[key] = { exists: (await redis.exists(key)) === 1, type: await redis.type(key), ttlSeconds: await redis.ttl(key) };
  }
  const [ranked, cartCount, lockCount, tokenCount, paymentLockCount] = await Promise.all([
    redis.zRangeWithScores('leaderboard:foods', 0, 499, { REV: true }),
    redisScanCount('cart:*'),
    redisScanCount('table:lock:*'),
    redisScanCount('token:block:*'),
    redisScanCount('payment:confirm:*')
  ]);
  const validFoodIds = new Set(mongo._foods.map(f => str(f._id)));
  const orphanRankEntries = ranked.filter(entry => !validFoodIds.has(str(entry.value)));
  check(orphanRankEntries.length === 0, 'REDIS_ZSET_ORPHAN_FOOD', first(orphanRankEntries));
  warn(details['menu:categories'].ttlSeconds !== -2, 'CACHE_NOT_PRESENT', 'menu:categories has not been created, or its TTL has expired');
  return {
    ping: await redis.ping(),
    keys: details,
    keyGroups: { cartCount, lockCount, tokenCount, paymentLockCount },
    leaderboard: { length: await redis.zCard('leaderboard:foods'), totalScore: ranked.reduce((sum, entry) => sum + entry.score, 0), topMembers: first(ranked.map(entry => ({ foodId: str(entry.value), score: entry.score }))), orphanMembers: orphanRankEntries.length }
  };
}

async function graphEvidence(mongo) {
  const session = neo4jDriver.session({ defaultAccessMode: neo4j.session.READ });
  try {
    const nodesResult = await session.run('MATCH (n) RETURN labels(n)[0] AS label, count(n) AS total');
    const relationsResult = await session.run('MATCH ()-[r]->() RETURN type(r) AS label, count(r) AS total');
    const foodResult = await session.run('MATCH (f:Food) OPTIONAL MATCH (f)-[:BELONGS_TO]->(c:Category) RETURN f.id AS foodId, collect(c.id) AS categories');
    const orderedResult = await session.run('MATCH (c:Customer)-[:ORDERED]->(f:Food) RETURN c.id AS customerId, f.id AS foodId');
    const totalsResult = await session.run('MATCH ()-[r:ORDERED]->() RETURN coalesce(sum(r.count), 0) AS totalQuantity');
    const nodes = Object.fromEntries(nodesResult.records.map(row => [row.get('label'), row.get('total').toNumber()]));
    const relationships = Object.fromEntries(relationsResult.records.map(row => [row.get('label'), row.get('total').toNumber()]));
    const categoryOfFood = new Map(mongo._foods.map(f => [str(f._id), str(f.category)]));
    const graphFoods = new Map(foodResult.records.map(row => [str(row.get('foodId')), row.get('categories').map(str)]));
    const missingFoods = mongo._foods.map(f => str(f._id)).filter(id => !graphFoods.has(id));
    const categoryMismatches = [...graphFoods].filter(([id, cats]) => !categoryOfFood.has(id) || !cats.includes(categoryOfFood.get(id)));
    const edges = new Set(orderedResult.records.map(row => str(row.get('customerId')) + ':' + str(row.get('foodId'))));
    const expectedEdges = new Set(mongo._orders.filter(o => o.customer && o.items).flatMap(o => o.items.map(item => str(o.customer) + ':' + str(item.food))));
    const missingOrderEdges = [...expectedEdges].filter(edge => !edges.has(edge));
    // Cross-store reconciliation reports discrepancies, never repairs automatically.
    warn(missingFoods.length === 0, 'NEO4J_MISSING_MONGO_FOODS', first(missingFoods));
    warn(categoryMismatches.length === 0, 'NEO4J_CATEGORY_DRIFT', first(categoryMismatches.map(([id, categories]) => ({ foodId: id, categories }))));
    warn(missingOrderEdges.length === 0, 'NEO4J_MISSING_ORDERED', first(missingOrderEdges));
    return {
      nodeCounts: nodes, relationshipCounts: relationships,
      orderedQuantityTotal: Number(totalsResult.records[0].get('totalQuantity').toString()),
      reconciliation: {
        missingFoodNodes: missingFoods.length, wrongOrMissingFoodCategoryLinks: categoryMismatches.length,
        missingOrderEdges: missingOrderEdges.length,
        missingFoodExamples: first(missingFoods), missingOrderExamples: first(missingOrderEdges)
      }
    };
  } finally {
    await session.close();
  }
}

try {
  await connectDatabases();
  const mongo = await mongoEvidence();
  const red = await redisEvidence(mongo);
  const graph = await graphEvidence(mongo);
  delete mongo._foods;
  delete mongo._orders;
  const report = {
    schemaVersion: 1, generatedAt: msNow(), mode: 'READ_ONLY',
    environment: { node: process.version, mongoDatabase: mongo.database },
    mongodb: mongo, redis: red, neo4j: graph,
    results: { errors: issues, warnings, correctness: issues.length ? 'FAIL' : 'PASS', synchronization: warnings.some(w => w.code.startsWith('NEO4J_')) ? 'WARN' : 'NO_GRAPH_DRIFT_FOUND' },
    note: 'Snapshot at one time; cross-engine reads are not transactional. Compare after background writes settle. Redis TTL and cache absence are normal. No performance conclusions from counts.'
  };
  const evidence = JSON.stringify(report, null, 2) + '\n';
  // Optional positional path writes clean JSON; stdout includes startup logs from connectDatabases().
  if (process.argv[2]) {
    writeFileSync(process.argv[2], evidence, 'utf8');
    console.error('Saved read-only evidence to: ' + process.argv[2]);
  } else process.stdout.write(evidence);
  if (issues.length && process.env.TEACHER_AUDIT_STRICT === '1') process.exitCode = 2;
} catch (error) {
  console.error('AUDIT_ERROR: ' + error.message);
  process.exitCode = 1;
} finally {
  await closeDatabases();
}
