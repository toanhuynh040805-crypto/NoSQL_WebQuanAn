// Compare two REAL read-only snapshots around ONE customer checkout.
// Usage: node scripts/teacher-compare.mjs before.json after.json 2
// 2 = number of food item units in the new order; no concurrent orders.
import { readFileSync } from 'node:fs';
const [beforePath, afterPath, expectedArgument] = process.argv.slice(2);
if (!beforePath || !afterPath || !expectedArgument) {
  console.error('Usage: node scripts/teacher-compare.mjs before.json after.json <new-order-item-quantity>');
  process.exit(1);
}
const expected = Number(expectedArgument);
if (!Number.isInteger(expected) || expected < 1) {
  console.error('Item quantity must be a positive integer.');
  process.exit(1);
}
const before = JSON.parse(readFileSync(beforePath, 'utf8').replace(/^\uFEFF/, ''));
const after = JSON.parse(readFileSync(afterPath, 'utf8').replace(/^\uFEFF/, ''));
const get = (data, path) => path.split('.').reduce((o, key) => o?.[key], data);
const fields = [
  { label: 'MongoDB new Orders', path: 'mongodb.counts.orders', expected: 1 },
  { label: 'Redis total leaderboard food quantity', path: 'redis.leaderboard.totalScore', expected },
  { label: 'Neo4j total ORDERED relationship quantity', path: 'neo4j.orderedQuantityTotal', expected }
];
let passed = true;
const checks = fields.map(field => {
  const oldValue = Number(get(before, field.path));
  const newValue = Number(get(after, field.path));
  const delta = newValue - oldValue;
  const ok = Number.isFinite(oldValue) && Number.isFinite(newValue) && delta === field.expected;
  if (!ok) passed = false;
  return { database: field.label, before: oldValue, after: newValue, delta, expectedDelta: field.expected, result: ok ? 'PASS' : 'FAIL' };
});
console.log(JSON.stringify({
  testType: 'Cross-database synchronization after one authenticated customer checkout',
  beforeCapturedAt: before.generatedAt,
  afterCapturedAt: after.generatedAt,
  expectedNewItemQuantity: expected, checks,
  verdict: passed ? 'PASS' : 'FAIL',
  caution: 'Requires a quiet demo database, one new customer order, and complete request execution. MongoDB and Neo4j/Redis writes are not one distributed transaction; this verifies outcomes, not atomicity or eventual recovery under failures.'
}, null, 2));
if (!passed) process.exitCode = 2;
