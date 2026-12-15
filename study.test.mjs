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

test('final accuracy counts wrong fields separately from interaction errors', () => {
  const expected = {name:'Ирина Примерова', category:'Перечень документов'};
  const answers = {name:'Иван Примеров', category:'Режим работы'};
  assert.deepEqual(score({reason:'submit', duration:2200, interactionErrors:1, answers}, expected),
    {outcome:'incorrect', duration:2200, interactionErrors:1, inputErrors:2});
});

test('a corrected interaction error does not reduce final accuracy', () => {
  const answers = {category:'Режим работы'};
  assert.deepEqual(score({reason:'submit', duration:2200, interactionErrors:1, answers}, answers),
    {outcome:'success', duration:2200, interactionErrors:1, inputErrors:0});
});

test('comparison ignores harmless whitespace, case and final message punctuation', () => {
  const expected = {name:'Ирина Примерова', email:'irina@example.test', message:'Прошу сообщить график работы центра'};
  const answers = {name:'  ИРИНА  Примерова  ', email:' IRINA@example.test ', message:' прошу  сообщить график работы центра. '};
  assert.deepEqual(score({reason:'submit', duration:2200, interactionErrors:0, answers}, expected),
    {outcome:'success', duration:2200, interactionErrors:0, inputErrors:0});
});

test('skipping records interactions but leaves final input accuracy unmeasured', () => {
  assert.deepEqual(score({reason:'skip', duration:2200, interactionErrors:3}, {email:'demo'}),
    {outcome:'skipped', duration:2200, interactionErrors:3, inputErrors:null});
});

test('score rejects invalid metrics and malformed answer payloads', () => {
  assert.throws(() => score({reason:'skip', duration:-1, interactionErrors:0}, {}), /invalid attempt/);
  assert.throws(() => score({reason:'skip', duration:100, interactionErrors:1.5}, {}), /invalid attempt/);
  assert.throws(() => score({reason:'submit', duration:100, interactionErrors:0, answers:{}}, {email:'demo'}), /invalid answers/);
});
