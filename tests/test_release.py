"""Verify the ZIP as delivered. All manager writes are confined to mock hosts."""
import hashlib
from io import BytesIO
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import release  # noqa: E402
sys.path.pop(0)


def sha(body):
    return hashlib.sha256(body).hexdigest()


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.sandbox = Path(directory.name).resolve()
        self.base = self.sandbox / 'reviewed'
        # Simulate the runtime folder separately from the local checkout.
        for relative in ['manage.py', *release.DOCS,
                         'dist/orbit.html', 'dist/orbit-demo.html',
                         'dist/manifest.json', 'dist/SHA256SUMS']:
            target = self.base / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / relative, target)
        change = patch.object(release, 'ROOT', self.base)
        change.start()
        self.addCleanup(change.stop)

    def test_deterministic_zip_has_only_the_reviewed_runtime_files(self):
        for relative in ('.env', '.git/config', '.ssh/id_rsa', '.DS_Store',
                         'dist/private.json', 'docs/history.txt', 'STATUS.md', 'tests/log.txt'):
            target = self.base / relative
            target.parent.mkdir(exist_ok=True)
            target.write_bytes(b'private-canary')
        line = release.package()
        self.assertEqual(line, release.package(check=True))
        path = self.base / 'release/Orbit-Web-6.10.0.zip'
        data = path.read_bytes()
        self.assertEqual(line, f'{sha(data)}  {path.name}')
        assets = ('orbit.html', 'orbit-demo.html')
        lines = [line]
        for name in assets:
            self.assertTrue((path.parent / name).is_file(), f'missing standalone release asset {name}')
            actual = (path.parent / name).read_bytes()
            self.assertEqual(actual, (self.base / 'dist' / name).read_bytes())
            lines.append(f'{sha(actual)}  {name}')
        self.assertEqual((path.parent / 'SHA256SUMS').read_text('ascii'), '\n'.join(lines) + '\n')
        # Independent downloadable files are checked, not only the ZIP.
        asset = path.parent / 'orbit-demo.html'
        original = asset.read_bytes()
        asset.write_bytes(original + b'edit')
        with self.assertRaises(ValueError):
            release.package(check=True)
        asset.write_bytes(original)
        self.assertEqual(data, release.archive())
        with zipfile.ZipFile(BytesIO(data)) as archive:
            self.assertIsNone(archive.testzip())
            self.assertFalse(archive.comment)
            self.assertEqual(len(archive.namelist()), len(set(archive.namelist())))
            for item in archive.infolist():
                name = item.filename
                self.assertRegex(name, r'^Orbit-Web-6\.10\.0/(?:manage\.py|README(?:\.ru)?\.md|LICENSE|'
                                       r'THIRD_PARTY_NOTICES\.txt|docs/(?:RELEASE\.md|[a-z-]+\.png)|'
                                       r'dist/(?:orbit(?:-demo)?\.html|manifest\.json|SHA256SUMS))$')
                self.assertTrue(stat.S_ISREG(item.external_attr >> 16))
                self.assertFalse(item.comment or item.extra)
                self.assertNotIn(b'private-canary', archive.read(item))
                self.assertEqual(archive.read(item), (self.base / name.split('/', 1)[1]).read_bytes())
            # README links continue to work after extracting the binary distribution.
            for relative in ('README.md', 'README.ru.md', 'docs/RELEASE.md'):
                filename = 'Orbit-Web-6.10.0/' + relative
                for url in re.findall(r'\]\(([^)]+)\)', archive.read(filename).decode()):
                    link = url.split('#')[0]
                    if link and '://' not in link:
                        normalized = (self.base / Path(relative).parent / link).resolve().relative_to(self.base)
                        self.assertIn('Orbit-Web-6.10.0/' + str(normalized), archive.namelist())

    def test_modified_page_or_linked_file_is_not_packaged(self):
        public = self.base / 'dist/orbit.html'
        data = public.read_bytes()
        public.write_bytes(data + b'edit')
        with self.assertRaises(ValueError):
            release.package()
        public.write_bytes(data)
        doc = self.base / 'README.md'
        doc.unlink()
        doc.symlink_to(ROOT / 'README.md')
        with self.assertRaises(ValueError):
            release.package()
        self.assertFalse((self.base / 'release').exists())

    def test_packaged_manager_and_page_install_then_uninstall_in_a_new_mock_root(self):
        with zipfile.ZipFile(BytesIO(release.archive())) as bundle:
            bundle.extractall(self.sandbox)
        directory = self.sandbox / 'Orbit-Web-6.10.0'
        root = self.sandbox / 'mock'
        web = root / 'usr/share/pve-manager/js'
        web.mkdir(parents=True)
        status = root / 'var/lib/dpkg/status'
        status.parent.mkdir(parents=True)
        status.write_text('Package: pve-manager\nStatus: install ok installed\nVersion: 9.3.1\n')
        stock = web / 'pvemanagerlib.js'
        stock.write_bytes(b'stock fixture')
        public = web / 'orbit-public.html'
        data = (ROOT / 'dist/orbit.html').read_bytes()

        def run(action):
            args = [] if action == 'check' else ['--root', str(root)]
            result = subprocess.run(
                [sys.executable, '-I', '-B', str(directory / 'manage.py'),
                 action, *args, '--sha256', sha(data)],
                cwd=self.sandbox, capture_output=True, timeout=15, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            return result.stdout

        run('check')
        run('install')
        self.assertEqual(public.read_bytes(), data)
        self.assertIn('6.10.0', run('status'))
        self.assertEqual(set(web.iterdir()), {stock, public})
        run('uninstall')
        self.assertEqual(set(web.iterdir()), {stock})
        self.assertEqual(stock.read_bytes(), b'stock fixture')


if __name__ == '__main__':
    unittest.main()
