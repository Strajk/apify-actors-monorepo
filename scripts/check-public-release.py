"""Check the actual staged release tree and branch history, never print secrets.

This is a narrow guard against known publication mistakes, not a complete secret
scanner. Local checkpoint refs are deliberately not part of a branch-only release.
"""
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def read_git_objects(rows):
    """Read one object at a time without launching Git for every ID."""
    command = ['git', 'cat-file', '--batch']
    with subprocess.Popen(command, cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as batch:
        for oid, name in rows:
            batch.stdin.write(oid + b'\n')
            batch.stdin.flush()
            header = batch.stdout.readline().split()
            if len(header) != 3 or header[0] != oid:
                raise RuntimeError(f'Cannot read Git object {oid.decode()}')
            _, kind, size = header
            size = int(size)
            data = batch.stdout.read(size)
            if len(data) != size or batch.stdout.read(1) != b'\n':
                raise RuntimeError(f'Incomplete Git object {oid.decode()}')
            yield oid, name, kind, data
        batch.stdin.close()
        if status := batch.wait():
            raise subprocess.CalledProcessError(status, command)


PATTERNS = {
    'private key': rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',
    'GitHub token': rb'\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{30,})',
    'Apify token': rb'\bapify_api_[A-Za-z0-9]{15,}',
    'AWS access ID': rb'\b(?:AKIA|ASIA)[A-Z0-9]{16}\b',
    'password-bearing database URL': rb'postgres(?:ql)?://[^\s/:]+:[^\s@]+@',
    'literal ScrapeOps credential': rb'''SCRAPEOPS_API_KEY['"]?\s*:\s*['"][a-fA-F0-9-]{36}['"]''',
}
failures = []

if git('rev-parse', '--is-shallow-repository').strip() == b'true':
    failures.append('History is shallow; use a full checkout before publishing')


def scan(data, location):
    for label, pattern in PATTERNS.items():
        if re.search(pattern, data):
            failures.append(f'{location}: suspected {label} (value withheld)')


index_objects = []
for entry in git('ls-files', '--stage', '-z').split(b'\0'):
    if not entry:
        continue
    metadata, name = entry.split(b'\t', 1)
    mode, oid, stage = metadata.split()
    name = name.decode()
    if stage != b'0':
        failures.append(f'{name}: unresolved merge entry')
        continue
    if mode == b'160000':
        failures.append(f'{name}: submodule content is outside this check; review it before publication')
        continue
    index_objects.append((oid, name))
    if mode == b'120000':
        failures.append(f'{name}: review symlink target before publication')
    if re.search(r'(^|/)\.env($|\.)', name) and not name.endswith('.example'):
        failures.append(f'{name}: environment file must not be published')

entries = {}
for _, name, kind, data in read_git_objects(index_objects):
    if kind != b'blob':
        failures.append(f'{name}: expected an indexed blob')
        continue
    entries[name] = data
    scan(data, f'index:{name}')

required = [
    'actors/_utils/runtime.node-test.js',
    'actors/fixtures/canyon/gravel-list.html',
    'actors/fixtures/canyon/ultimate.html',
    'actors-classic/bikero-cz-py/utils.py',
    'actors-classic/bikero-cz-py/test_scraper.py',
    'actors-classic/bikero-cz-py/fixtures/supplier-stock.html',
]
for name in required:
    if not entries.get(name):
        failures.append(f'{name}: missing or empty staged release asset')

manifest = 'actors/package.json'
try:
    dependencies = json.loads(entries.get(manifest, b''))['dependencies']
    if not isinstance(dependencies, dict):
        raise TypeError('Expected a dependencies object')
    for dependency in ['apify', 'crawlee']:
        if not dependencies.get(dependency):
            failures.append(f'{manifest}: missing {dependency} dependency')
except (ValueError, TypeError, KeyError):
    failures.append(f'{manifest}: invalid staged dependency manifest')

# Scan blobs reachable from the branch to be published, not checkpoint refs.
history = (row.partition(b' ')[::2] for row in git('rev-list', '--objects', 'HEAD').split(b'\n') if row)
for oid, name, kind, data in read_git_objects(history):
    if kind == b'blob':
        scan(data, f'HEAD history:{name.decode(errors="replace")}:{oid.decode()[:12]}')

if not any(name in entries for name in ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING']):
    failures.append('Repository-wide license is not staged; select release terms first')

if failures:
    print('\n'.join(f'FAIL: {message}' for message in failures))
    raise SystemExit(1)
print('Staged assets and known credential-pattern checks passed for index + HEAD history.')
print('Not an exhaustive secrets audit. Publish only intended branch refs, never --mirror or .git.')
