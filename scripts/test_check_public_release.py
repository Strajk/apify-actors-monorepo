import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


SCRIPT = Path(__file__).with_name('check-public-release.py')
FIXTURES = (
    'actors/_utils/runtime.node-test.js',
    'actors/fixtures/canyon/gravel-list.html',
    'actors/fixtures/canyon/ultimate.html',
    'actors-classic/bikero-cz-py/utils.py',
    'actors-classic/bikero-cz-py/test_scraper.py',
    'actors-classic/bikero-cz-py/fixtures/supplier-stock.html',
)


class PublicReleaseCheckTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.git('init', '-q', '--template=')
        (self.root / 'scripts').mkdir()
        shutil.copyfile(SCRIPT, self.root / 'scripts' / SCRIPT.name)
        self.write('LICENSE', 'License fixture, not repository policy.\n')
        self.write('actors/package.json', json.dumps({'dependencies': {'apify': '^3', 'crawlee': '^3'}}))
        for path in FIXTURES:
            self.write(path, 'fixture\n')
        self.git('add', '-f', '--', '.')
        self.commit()

    def write(self, name, contents):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(contents, encoding='utf-8')

    def git(self, *args):
        return subprocess.run(
            ['git', '-c', 'core.hooksPath=/dev/null', *args], cwd=self.root,
            capture_output=True, text=True, check=True, timeout=15,
        )

    def commit(self):
        self.git('-c', 'user.name=Release Test', '-c', 'user.email=test@example.invalid',
                 'commit', '--no-gpg-sign', '-qm', 'fixture')

    def check_release(self, cwd=None):
        return subprocess.run(
            [sys.executable, f'scripts/{SCRIPT.name}'], cwd=cwd or self.root,
            capture_output=True, text=True, timeout=15,
        )

    def test_accepts_complete_index(self):
        result = self.check_release()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_requires_staged_license_and_fixtures(self):
        fixture = FIXTURES[-1]
        self.git('rm', '--cached', '--', 'LICENSE', fixture)
        result = self.check_release()
        self.assertEqual(result.returncode, 1)
        self.assertIn(f'{fixture}: missing or empty staged release asset', result.stdout)
        self.assertIn('Repository-wide license is not staged', result.stdout)

    def test_detects_staged_and_historical_credentials_without_echoing_them(self):
        token = 'ghp' + '_' + 'X' * 24  # Synthetic fixture, not a credential.
        self.write('sample.txt', token)
        self.assertEqual(self.check_release().returncode, 0)
        self.git('add', '-f', '--', 'sample.txt')
        staged = self.check_release()
        self.assertEqual(staged.returncode, 1)
        self.assertIn('index:sample.txt: suspected GitHub token', staged.stdout)
        self.assertNotIn(token, staged.stdout + staged.stderr)

        self.commit()
        self.git('rm', '--', 'sample.txt')
        history = self.check_release()
        self.assertEqual(history.returncode, 1)
        self.assertNotIn('index:sample.txt', history.stdout)
        self.assertIn('HEAD history:sample.txt:', history.stdout)
        self.assertNotIn(token, history.stdout + history.stderr)

    def test_rejects_shallow_history(self):
        nested = self.root / 'shallow'
        self.git('clone', '-q', '--depth=1', self.root.as_uri(), str(nested))
        result = self.check_release(nested)
        self.assertEqual(result.returncode, 1)
        self.assertIn('History is shallow', result.stdout)

    def test_reports_submodules_instead_of_reading_them_as_blobs(self):
        oid = self.git('rev-parse', 'HEAD').stdout.strip()
        self.git('update-index', '--add', '--cacheinfo', f'160000,{oid},vendor/example')
        result = self.check_release()
        self.assertEqual(result.returncode, 1)
        self.assertIn('vendor/example: submodule content is outside this check', result.stdout)
        self.assertNotIn('Traceback', result.stderr)
