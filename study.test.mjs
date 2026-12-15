import test from 'node:test';
import assert from 'node:assert/strict';
import { assign, score } from './study.mjs';

test('each block of eight covers every combination', () => {
  const counts = new Map();
  for (let i = 0; i < 24; i++) {
    const {variant, first} = assign(counts);
    const key = `${variant}:${first}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  assert.deepEqual([...counts.values()], Array(8).fill(3));
});

test('wrong final answer counts as an extra error and a failed attempt', () => {
  assert.deepEqual(score({reason:'submit', duration:2200, errors:1, answers:{email:'wrong'}}, {email:'demo'}), {outcome:'incorrect', duration:2200, errors:2});
  assert.throws(() => score({reason:'skip', duration:-1, errors:0}, {}));
});
