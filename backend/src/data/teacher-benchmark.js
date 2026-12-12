// Read-only latency measurements for MongoDB, Redis and Neo4j.
// Measures different, labeled operations; these numbers are NOT a fair
// head-to-head database comparison and are NOT a load/stress test.
import { performance } from 'node:perf_hooks';
import mongoose from 'mongoose';
import neo4j from 'neo4j-driver';
import { connectDatabases, closeDatabases, redis, neo4jDriver } from '../config/database.js';

const runs = Number(process.env.TEACHER_BENCH_RUNS || 50);
const warmups = 5;
if (!Number.isInteger(runs) || runs < 10 || runs > 300) {
  console.error('TEACHER_BENCH_RUNS must be an integer from 10 to 300');
  process.exit(1);
}
const round = value => Number(value.toFixed(3));
function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = p => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
  return {
    iterations: values.length,
    minMs: round(sorted[0]),
    meanMs: round(values.reduce((s, v) => s + v, 0) / values.length),
    p50Ms: round(percentile(0.50)),
    p95Ms: round(percentile(0.95)),
    maxMs: round(sorted.at(-1))
  };
}
async function sample(label, fn) {
  const values = [];
  let example = null;
  for (let i = 0; i < warmups + runs; i++) {
    const start = performance.now();
    example = await fn();
    const duration = performance.now() - start;
    if (i >= warmups) values.push(duration);
  }
  return { operation: label, ...summarize(values), resultType: typeof example };
}
try {
  await connectDatabases();
  const session = neo4jDriver.session({ defaultAccessMode: neo4j.session.READ });
  let results;
  try {
    // Each operation returns a small result, but has different indexing,
    // serialization and query overhead. Report each operation separately.
    results = [
      await sample('MongoDB: indexed Food.findOne({isAvailable:true})', async () =>
        mongoose.connection.db.collection('foods').findOne(
          { isAvailable: true }, { projection: { _id: 1, name: 1, price: 1 } })),
      await sample('Redis: ZREVRANGE leaderboard:foods top 10', async () =>
        redis.zRange('leaderboard:foods', 0, 9, { REV: true })),
      await sample('Neo4j: MATCH Food-BELONGS_TO-Category LIMIT 10', async () => {
        const r = await session.run(
          'MATCH (f:Food)-[:BELONGS_TO]->(c:Category) RETURN f.id AS foodId, c.id AS categoryId LIMIT 10'
        );
        return r.records.length;
      })
    ];
  } finally {
    await session.close();
  }
  process.stdout.write(JSON.stringify({
    generatedAt: new Date().toISOString(), mode: 'READ_ONLY',
    runs, warmups, machine: { node: process.version, platform: process.platform, arch: process.arch },
    results,
    methodology: 'Each query first runs 5 warmups; then 50 sequential elapsed-time measurements by performance.now(). No concurrent clients and no database writes.',
    limitations: [
      'Operations differ in complexity, network round trips, data sizes and indexes: do not use their timings to rank which database product is faster.',
      'Read-only single-client local latency, NOT throughput, concurrency or production load test.',
      'For cache effectiveness, separately benchmark the same HTTP endpoint with cold and warm cache and document which cache state was measured.'
    ]
  }, null, 2) + '\n');
} catch (error) {
  console.error('BENCHMARK_ERROR: ' + error.message);
  process.exitCode = 1;
} finally {
  await closeDatabases();
}
