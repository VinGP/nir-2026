import { createHash, randomInt } from 'node:crypto';
import { Pool } from 'pg';
import { assign, detectDevice, score } from '../../../study.mjs';
import tasks from '../../../tasks.json';

const pool = new Pool({host:process.env.PGHOST, max:5, connectionTimeoutMillis:4000, statement_timeout:5000});
const order = first => [first, first === 'appointment' ? 'request' : 'appointment'];
const view = (row, position) => ({variant:row.variant, first:row.first, taskSet:row.task_set, position});

export async function GET() {
  try {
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
    if (!input || typeof input.token !== 'string' || !/^[0-9a-f-]{36}$/.test(input.token) || !['join','resume','save'].includes(input.action)) throw new Error();
  } catch { return new Response(null, {status:400}); }

  if (input.action === 'join' && (input.consent !== true || !['18–24','25–39','40–59','60+'].includes(input.age) || !['','female','male','other'].includes(input.sex) || !['rarely','sometimes','often'].includes(input.experience))) return new Response(null, {status:400});
  const key = createHash('sha256').update(input.token).digest('hex');
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    if (input.action === 'join') await client.query('SELECT pg_advisory_xact_lock(418276)');
    let {rows:[row]} = await client.query('SELECT * FROM participants WHERE token_hash=$1 FOR UPDATE', [key]);
    if (!row && input.action === 'join') {
      const {rows} = await client.query('SELECT variant, first, count(*)::int AS n FROM participants GROUP BY variant, first');
      const {variant, first} = assign(new Map(rows.map(r => [`${r.variant}:${r.first}`, r.n])));
      const device = detectDevice(request.headers.get('user-agent') ?? '', request.headers.get('sec-ch-ua-mobile') ?? '');
      ({rows:[row]} = await client.query(`INSERT INTO participants (token_hash, variant, first, task_set, age, sex, experience, device)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [key,variant,first,randomInt(4),input.age,input.sex,input.experience,device]));
    }
    if (!row) { await client.query('ROLLBACK'); return new Response(null, {status:404}); }
    const {rows:[{n}]} = await client.query('SELECT count(*)::int AS n FROM attempts WHERE participant_id=$1', [row.id]);
    let position = n;
    if (input.action === 'save') {
      if (![0,1].includes(input.position) || input.position > n) { await client.query('ROLLBACK'); return new Response(null, {status:409}); }
      if (input.position === n) {
        const scenario = order(row.first)[n];
        let result;
        try { result = score(input, tasks[scenario][row.task_set].expected); }
        catch { await client.query('ROLLBACK'); return new Response(null, {status:400}); }
        await client.query(`INSERT INTO attempts (participant_id, position, scenario, outcome, duration_ms, errors)
          VALUES ($1,$2,$3,$4,$5,$6)`, [row.id,n,scenario,result.outcome,result.duration,result.errors]);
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
