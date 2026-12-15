"""Export research metrics using an authenticated kubectl context."""
from pathlib import Path
import subprocess
import sys

queries = {
    'attempts.csv': '''SELECT p.id AS participant, p.age, p.sex, p.experience, p.device,
        p.variant, p.first AS first_scenario, p.task_set, a.position + 1 AS task_number,
        a.scenario, a.outcome, a.duration_ms, a.errors
        FROM participants p LEFT JOIN attempts a ON a.participant_id=p.id ORDER BY p.id,a.position''',
    'summary.csv': '''SELECT p.variant, a.scenario, a.position + 1 AS task_number,
        count(*) AS saved_attempts, count(*) FILTER (WHERE outcome='success') AS successes,
        count(*) FILTER (WHERE outcome='skipped') AS skipped,
        round(100.0 * count(*) FILTER (WHERE outcome='success') / count(*), 2) AS success_pct,
        round((percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)
          FILTER (WHERE outcome='success') / 1000)::numeric, 2) AS median_success_seconds,
        round(avg(errors), 2) AS mean_errors
        FROM participants p JOIN attempts a ON a.participant_id=p.id
        GROUP BY p.variant,a.scenario,a.position ORDER BY a.position,a.scenario,p.variant''',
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
