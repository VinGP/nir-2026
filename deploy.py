from pathlib import Path
import hashlib
import io
import secrets
import subprocess
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parent


def kubectl(*args, data=None, capture=False):
    return subprocess.run(['kubectl', *args], input=data, capture_output=capture, check=True).stdout


def apply(data):
    kubectl('-n', 'nir-test', 'apply', '-f', '-', data=data)


if '--bootstrap' in sys.argv:
    apply(b'apiVersion: v1\nkind: Namespace\nmetadata: {name: nir-test}\n')
    existing = kubectl('-n', 'nir-test', 'get', 'secret', 'postgres', '--ignore-not-found', '-o', 'name', capture=True)
    if not existing:
        with tempfile.TemporaryDirectory() as directory:
            password = Path(directory) / 'password'
            password.write_text(secrets.token_hex(32), encoding='ascii')
            kubectl('-n', 'nir-test', 'create', 'secret', 'generic', 'postgres', f'--from-file=password={password}')
    schema = kubectl('-n', 'nir-test', 'create', 'configmap', 'postgres-schema', f'--from-file={ROOT / "k8s/schema.sql"}', '--dry-run=client', '-o', 'yaml', capture=True)
    apply(schema)
    apply((ROOT / 'k8s/database.yaml').read_bytes())
    kubectl('-n', 'nir-test', 'rollout', 'status', 'statefulset/postgres', '--timeout=180s')

files = [ROOT / name for name in ['package.json', 'package-lock.json', 'study.mjs', 'tasks.json', 'tasks-v1.json']]
files.extend(sorted(p for p in (ROOT / 'app').rglob('*') if p.is_file()))
digest = hashlib.sha256()
with tempfile.TemporaryDirectory() as directory:
    bundle = Path(directory) / 'source.tgz'
    with tarfile.open(bundle, 'w:gz') as tar:
        for path in files:
            relative = path.relative_to(ROOT).as_posix()
            data = path.read_bytes()
            digest.update(relative.encode() + b'\0' + data)
            entry = tarfile.TarInfo(relative)
            entry.size = len(data)
            tar.addfile(entry, io.BytesIO(data))
    name = 'source-' + digest.hexdigest()[:16]
    if not kubectl('-n', 'nir-test', 'get', 'configmap', name, '--ignore-not-found', '-o', 'name', capture=True):
        kubectl('-n', 'nir-test', 'create', 'configmap', name, f'--from-file=source.tgz={bundle}')
apply((ROOT / 'k8s/app.yaml').read_bytes().replace(b'SOURCE_CONFIG_MAP', name.encode()))
kubectl('-n', 'nir-test', 'rollout', 'status', 'deployment/nir-test', '--timeout=420s')
