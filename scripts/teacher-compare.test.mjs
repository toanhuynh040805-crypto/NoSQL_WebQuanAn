import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function fixture(orders, redisScore, neoOrdered) {
  return {
    generatedAt: 'SYNTHETIC_TEST_FIXTURE_NOT_REAL_MEASUREMENT',
    mongodb: { counts: { orders } },
    redis: { leaderboard: { totalScore: redisScore } },
    neo4j: { orderedQuantityTotal: neoOrdered }
  };
}
function runComparison(before, after) {
  const directory = mkdtempSync(join(tmpdir(), 'teacher-compare-test-'));
  try {
    const pre = join(directory, 'before.json');
    const post = join(directory, 'after.json');
    writeFileSync(pre, JSON.stringify(before));
    writeFileSync(post, JSON.stringify(after));
    return spawnSync(process.execPath, ['scripts/teacher-compare.mjs', pre, post, '2'], {
      cwd: process.cwd(), encoding: 'utf8'
    });
  } finally { rmSync(directory, { recursive: true, force: true }); }
}
test('synthetic example: one order with quantity=2 updates all three counters', () => {
  const result = runComparison(fixture(6, 11, 9), fixture(7, 13, 11));
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.verdict, 'PASS');
  assert.equal(output.checks.length, 3);
});
test('synthetic example: Neo4j write missing is detected, not reported as PASS', () => {
  const result = runComparison(fixture(6, 11, 9), fixture(7, 13, 9));
  assert.equal(result.status, 2, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.verdict, 'FAIL');
  assert.equal(output.checks[2].result, 'FAIL');
});
