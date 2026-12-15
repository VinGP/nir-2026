import { randomInt } from 'node:crypto';

export function detectDevice(agent, mobileHint = '') {
  if (/ipad|tablet|kindle|silk/i.test(agent)) return 'tablet';
  if (mobileHint === '?1' || /iphone|ipod|mobile/i.test(agent)) return 'phone';
  if (/android/i.test(agent)) return 'tablet';
  if (/windows|macintosh|linux|cros/i.test(agent)) return 'computer';
  return 'unknown';
}

export function assign(counts) {
  const groups = [...'ABCD'].flatMap(variant => ['appointment', 'request'].map(first => ({variant, first})));
  const count = g => counts.get(`${g.variant}:${g.first}`) ?? 0;
  const min = Math.min(...groups.map(count));
  const candidates = groups.filter(g => count(g) === min);
  return candidates[randomInt(candidates.length)];
}

export function scenarioAt(first, position) {
  if (position === 0) return first;
  if (position === 1) return first === 'appointment' ? 'request' : 'appointment';
  return null;
}

export function score(input, expected) {
  const {reason, duration, errors, answers} = input;
  if (!['submit', 'skip'].includes(reason) || !Number.isInteger(duration) || duration < 0 || duration > 86400000 || !Number.isInteger(errors) || errors < 0 || errors > 10000) throw new Error('invalid attempt');
  if (reason === 'skip') return {outcome:'skipped', duration, errors};
  if (!answers || !Object.keys(expected).every(key => typeof answers[key] === 'string' && answers[key].length <= 250)) throw new Error('invalid answers');
  const success = Object.entries(expected).every(([key, value]) => answers[key].trim() === value);
  return {outcome:success ? 'success' : 'incorrect', duration, errors:errors + Number(!success)};
}
