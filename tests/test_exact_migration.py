"""Run the shipped manager in a temporary local PVE layout against public release bytes."""
import hashlib
from io import BytesIO
import lzma
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import release  # noqa: E402
sys.path.pop(0)
OLD_SUM = 'c94a23f95da7c93405587f21a3931184b2102e27c8c73f627ec4c93f5481b8a8'


class ExactMigrationTests(unittest.TestCase):
    def test_verified_predecessor_updates_and_restores_exactly(self):
        # Original public dist/orbit.html in commit b581e1f53a0340a96b1bf81f10cb5cd0e73d0a59.
        # Test-only compressed bytes keep this gate offline, including in shallow checkouts.
        previous = lzma.decompress((ROOT / 'tests/fixtures/orbit-web-6.9.1.html.xz').read_bytes())
        self.assertEqual(hashlib.sha256(previous).hexdigest(), OLD_SUM)
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work).resolve()
            with zipfile.ZipFile(BytesIO(release.archive())) as bundle:
                bundle.extractall(folder)
            pkg = folder / 'Orbit-Web-6.9.2'
            current = (pkg / 'dist/orbit.html').read_bytes()
            target_sum = hashlib.sha256(current).hexdigest()
            self.assertNotEqual(target_sum, OLD_SUM)
            root = folder / 'host'
            web = root / 'usr/share/pve-manager/js'
            web.mkdir(parents=True)
            package = root / 'var/lib/dpkg/status'
            package.parent.mkdir(parents=True)
            dpkg = b'Package: pve-manager\nStatus: install ok installed\nVersion: 9.0.4\n'
            package.write_bytes(dpkg)
            stock = web / 'pvemanagerlib.js'
            stock.write_bytes(b'untouched')
            public = web / 'orbit-public.html'
            backup = root / 'var/lib/orbit-web/pre-692.html'

            def run(action, *, ok=True):
                cmd = [sys.executable, '-I', '-B', str(pkg / 'manage.py'), action,
                       '--root', str(root)]
                if action != 'backup':
                    cmd += ['--sha256', target_sum]
                if action in ('backup', 'update', 'rollback'):
                    cmd += ['--backup', 'pre-692']
                result = subprocess.run(cmd, cwd=folder, capture_output=True,
                                        text=True, timeout=10)
                self.assertEqual(result.returncode == 0, ok, result.stderr or result.stdout)
                return result.stdout

            # An edited predecessor retaining its real version marker is not a migration source.
            public.write_bytes(previous + b'<!-- local edit -->')
            public.chmod(0o644)
            for action in ('status', 'install', 'backup', 'update', 'rollback', 'uninstall'):
                run(action, ok=False)
            self.assertEqual(public.read_bytes(), previous + b'<!-- local edit -->')
            self.assertFalse(backup.parent.exists())

            public.write_bytes(previous)
            self.assertIn('Verified Orbit 6.9.1.', run('status'))
            run('update', ok=False)  # migration without a backup cannot proceed
            run('backup')
            self.assertEqual(backup.read_bytes(), previous)
            self.assertEqual(stat.S_IMODE(backup.stat().st_mode), 0o600)
            self.assertEqual(stat.S_IMODE(backup.parent.stat().st_mode), 0o700)
            run('backup', ok=False)  # no overwrite
            backup.chmod(0o644)
            run('update', ok=False)
            self.assertEqual(public.read_bytes(), previous)
            backup.chmod(0o600)
            run('update')
            self.assertEqual(public.read_bytes(), current)
            self.assertEqual(stat.S_IMODE(public.stat().st_mode), 0o644)
            self.assertIn('Verified Orbit 6.9.2.', run('status'))
            (pkg / 'dist').rename(folder / 'unavailable-assets')  # rollback is offline
            run('rollback')
            self.assertEqual(public.read_bytes(), previous)
            self.assertEqual(stat.S_IMODE(public.stat().st_mode), 0o644)
            self.assertIn('Verified Orbit 6.9.1.', run('status'))
            self.assertEqual(backup.read_bytes(), previous)
            self.assertEqual(stock.read_bytes(), b'untouched')
            self.assertEqual(package.read_bytes(), dpkg)
            self.assertEqual(set(web.iterdir()), {stock, public})
            self.assertEqual(set(backup.parent.iterdir()), {backup})
