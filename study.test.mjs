import test from 'node:test';
import assert from 'node:assert/strict';
import { assign, detectDevice, scenarioAt, score } from './study.mjs';

test('each participant receives exactly one of each scenario in either order', () => {
  assert.deepEqual([0, 1, 2].map(position => scenarioAt('appointment', position)), ['appointment', 'request', null]);
  assert.deepEqual([0, 1, 2].map(position => scenarioAt('request', position)), ['request', 'appointment', null]);
});

test('device detection handles phones, tablets, computers and absent information', () => {
  assert.equal(detectDevice('Mozilla/5.0 (Linux; Android 14) Mobile'), 'phone');
  assert.equal(detectDevice('Mozilla/5.0 (Linux; Android 14)'), 'tablet');
  assert.equal(detectDevice('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), 'tablet');
  assert.equal(detectDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'computer');
  assert.equal(detectDevice('', '?1'), 'phone');
  assert.equal(detectDevice(''), 'unknown');
});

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
