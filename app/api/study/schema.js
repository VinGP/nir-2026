// Additive migration. Existing sessions keep their original protocol and metrics.
export const PROTOCOL = 2;

let ready;
export function ensureStudySchema(pool) {
  ready ??= (async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(418277)');
      await client.query(`
        ALTER TABLE participants ADD COLUMN IF NOT EXISTS protocol_version smallint NOT NULL DEFAULT 1;
        ALTER TABLE attempts ADD COLUMN IF NOT EXISTS input_errors integer CHECK (input_errors >= 0);
        CREATE TABLE IF NOT EXISTS attempt_starts (
          participant_id bigint NOT NULL REFERENCES participants(id),
          position smallint NOT NULL CHECK (position IN (0,1)),
          started_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (participant_id, position)
        );
      `);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  })().catch(error => {
    ready = undefined;
    throw error;
  });
  return ready;
}
