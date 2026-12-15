"""Export research metrics using an authenticated kubectl context."""
from pathlib import Path
import subprocess
import sys

# Enumerate both slots; a start without a final submission remains visible.
attempt_rows = '''SELECT p.id AS participant, p.age, p.sex, p.experience, p.device,
    p.protocol_version, p.joined_at, p.variant, p.first AS first_scenario, p.task_set,
    slot.position + 1 AS task_number,
    CASE WHEN slot.position=0 THEN p.first
         WHEN p.first='appointment' THEN 'request' ELSE 'appointment' END AS scenario,
    CASE WHEN a.outcome IS NOT NULL THEN a.outcome
         WHEN s.started_at IS NOT NULL THEN 'unfinished' ELSE 'not_started_or_not_recorded' END AS outcome,
    s.started_at, a.saved_at, a.duration_ms,
    CASE WHEN p.protocol_version=1 THEN a.errors END AS legacy_errors,
    CASE WHEN p.protocol_version>=2 THEN a.errors END AS interaction_errors,
    a.input_errors
    FROM participants p CROSS JOIN (VALUES(0),(1)) AS slot(position)
    LEFT JOIN attempt_starts s ON s.participant_id=p.id AND s.position=slot.position
    LEFT JOIN attempts a ON a.participant_id=p.id AND a.position=slot.position'''
queries = {
    'attempts.csv': attempt_rows + ' ORDER BY participant,task_number',
    'summary.csv': f'''WITH data AS ({attempt_rows})
        SELECT protocol_version,variant,scenario,task_number,
        count(*) FILTER (WHERE outcome!='not_started_or_not_recorded') AS started_or_saved,
        count(*) FILTER (WHERE saved_at IS NOT NULL) AS saved_attempts,
        count(*) FILTER (WHERE outcome='success') AS successes,
        count(*) FILTER (WHERE outcome='skipped') AS skipped,
        count(*) FILTER (WHERE outcome='unfinished') AS unfinished,
        round(100.0 * count(*) FILTER (WHERE outcome='success') /
          NULLIF(count(*) FILTER (WHERE outcome!='not_started_or_not_recorded'),0), 2) AS success_pct,
        round((percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)
          FILTER (WHERE outcome='success') / 1000)::numeric, 2) AS median_success_seconds,
        round(avg(legacy_errors), 2) AS mean_legacy_errors,
        round(avg(interaction_errors), 2) AS mean_interaction_errors,
        round(avg(input_errors), 2) AS mean_input_errors
        FROM data GROUP BY protocol_version,variant,scenario,task_number
        ORDER BY protocol_version,task_number,scenario,variant''',
}
destination = Path(sys.argv[1] if len(sys.argv) > 1 else 'results')
destination.mkdir(parents=True, exist_ok=True)
for filename, query in queries.items():
    result = subprocess.run(['kubectl', '-n', 'nir-test', 'exec', 'postgres-0', '--', 'psql',
        '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'nir', '-d', 'nir',
        '-c', f'COPY ({query}) TO STDOUT WITH CSV HEADER'], capture_output=True, check=True)
    path = destination / filename
    path.write_bytes(b'\xef\xbb\xbf' + result.stdout)
    print(path)
