import { createHash, randomInt } from 'node:crypto';
import { Pool } from 'pg';
import { assign, detectDevice, scenarioAt, score } from '../../../study.mjs';
import tasks from '../../../tasks.json';
import legacyTasks from '../../../tasks-v1.json';
import {ensureStudySchema, PROTOCOL} from './schema';

const pool = new Pool({host:process.env.PGHOST, max:5, connectionTimeoutMillis:4000, statement_timeout:5000});
const view = (row, position) => ({variant:row.variant, first:row.first, taskSet:row.task_set, position, scenario:scenarioAt(row.first, position), protocolVersion:row.protocol_version});

// Let in-progress sessions complete with the same texts and rules they started with.
function scoreLegacy({reason,duration,interactionErrors,answers}, expected) {
  if (!['submit','skip'].includes(reason) || !Number.isInteger(duration) || duration < 0 || duration > 86400000 || !Number.isInteger(interactionErrors) || interactionErrors < 0 || interactionErrors > 10000) throw new Error('invalid attempt');
  if (reason === 'skip') return {outcome:'skipped', duration, interactionErrors, inputErrors:null};
  if (!answers || !Object.keys(expected).every(key => typeof answers[key] === 'string' && answers[key].length <= 250)) throw new Error('invalid answers');
  const success = Object.entries(expected).every(([key, value]) => answers[key].trim() === value);
  return {outcome:success ? 'success' : 'incorrect', duration, interactionErrors:interactionErrors + Number(!success), inputErrors:null};
}

export async function GET() {
  try {
    await ensureStudySchema(pool);
    await pool.query('SELECT 1 FROM participants LIMIT 1');
    return Response.json({ready:true});
  } catch {
    return Response.json({ready:false}, {status:503});
  }
}

export async function POST(request) {
  let input;
  try {
    const text = await request.text();
    if (text.length > 8192) return new Response(null, {status:413});
    input = JSON.parse(text);
    if (!input || typeof input.token !== 'string' || !/^[0-9a-f-]{36}$/.test(input.token) || !['join','resume','start','save'].includes(input.action)) throw new Error();
  } catch { return new Response(null, {status:400}); }

  if (input.action === 'join' && (input.consent !== true || !['18–24','25–39','40–59','60+'].includes(input.age) || !['','female','male','other'].includes(input.sex) || !['rarely','sometimes','often'].includes(input.experience))) return new Response(null, {status:400});
  const key = createHash('sha256').update(input.token).digest('hex');
  let client;
  try {
    await ensureStudySchema(pool);
    client = await pool.connect();
    await client.query('BEGIN');
    if (input.action === 'join') await client.query('SELECT pg_advisory_xact_lock(418276)');
    let {rows:[row]} = await client.query('SELECT * FROM participants WHERE token_hash=$1 FOR UPDATE', [key]);
    if (!row && input.action === 'join') {
      const {rows} = await client.query('SELECT variant, first, count(*)::int AS n FROM participants WHERE protocol_version=$1 GROUP BY variant, first', [PROTOCOL]);
      const {variant, first} = assign(new Map(rows.map(r => [`${r.variant}:${r.first}`, r.n])));
      const device = detectDevice(request.headers.get('user-agent') ?? '', request.headers.get('sec-ch-ua-mobile') ?? '');
      ({rows:[row]} = await client.query(`INSERT INTO participants (token_hash, variant, first, task_set, age, sex, experience, device, protocol_version)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [key,variant,first,randomInt(4),input.age,input.sex,input.experience,device,PROTOCOL]));
    }
    if (!row) { await client.query('ROLLBACK'); return new Response(null, {status:404}); }
    const {rows:[{n}]} = await client.query('SELECT count(*)::int AS n FROM attempts WHERE participant_id=$1', [row.id]);
    let position = n;
    if (input.action === 'start') {
      if (![0,1].includes(input.position) || input.position !== n) { await client.query('ROLLBACK'); return new Response(null, {status:409}); }
      await client.query('INSERT INTO attempt_starts (participant_id, position) VALUES ($1,$2) ON CONFLICT DO NOTHING', [row.id,n]);
    }
    if (input.action === 'save') {
      if (![0,1].includes(input.position) || input.position > n) { await client.query('ROLLBACK'); return new Response(null, {status:409}); }
      if (input.position === n) {
        const scenario = scenarioAt(row.first, n);
        const legacy = row.protocol_version === 1;
        if (!legacy) {
          const started = await client.query('SELECT 1 FROM attempt_starts WHERE participant_id=$1 AND position=$2', [row.id,n]);
          if (!started.rowCount) { await client.query('ROLLBACK'); return new Response(null, {status:409}); }
        }
        let result;
        try {
          result = legacy
            ? scoreLegacy({...input, interactionErrors:input.interactionErrors ?? input.errors}, legacyTasks[scenario][row.task_set].expected)
            : score(input, tasks[scenario][row.task_set].expected);
        }
        catch { await client.query('ROLLBACK'); return new Response(null, {status:400}); }
        await client.query(`INSERT INTO attempts (participant_id, position, scenario, outcome, duration_ms, errors, input_errors)
          VALUES ($1,$2,$3,$4,$5,$6,$7)`, [row.id,n,scenario,result.outcome,result.duration,result.interactionErrors,result.inputErrors]);
        position++;
      }
    }
    await client.query('COMMIT');
    return Response.json(view(row, position));
  } catch (error) {
    await client?.query('ROLLBACK').catch(() => {});
    console.error('Study database error', error.code || error.name);
    return new Response(null, {status:503});
  } finally { client?.release(); }
}
