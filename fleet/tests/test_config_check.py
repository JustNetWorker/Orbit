"""Offline CLI preflight contracts; only synthetic local files are loaded."""
import contextlib
import io
import json
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from orbitfleet import __main__ as cli
from orbitfleet import auth


SOURCE = Path(__file__).resolve().parents[1]
SECRET = 'fixture-local-secret'
POWER_SECRET = 'fixture-management-secret'
OWNER_PASSWORD = 'fixture-only-passphrase'
ENDPOINT = 'https://private-fixture.example:8006'
PASSED = 'Orbit Fleet configuration check passed (local files only).'
FAILED = ('Orbit Fleet configuration check failed. Check local configuration, '
          'file permissions and managed verifier/TLS.')


class ConfigCheckTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.conf = self.root / 'config'
        self.conf.mkdir(mode=0o700)
        self.file = self.conf / 'config.json'
        self.token = self.conf / 'read.token'
        self.state = self.root / 'state'
        self.cert = self.conf / 'ui-cert.pem'
        self.key = self.conf / 'ui-key.pem'
        self.raw = {'version': 1, 'sites': [{
            'id': 'fixture-site', 'label': 'Private fixture label',
            'endpoint': ENDPOINT, 'connect_ip': '192.168.10.2',
            'token_file': 'read.token',
        }]}
        self.write(self.file, json.dumps(self.raw))
        self.write(self.token, 'fixture@pve!read=' + SECRET)

    def write(self, path, text, mode=0o600):
        path.write_text(text, encoding='utf-8')
        path.chmod(mode)

    def tree(self):
        """Detect changed content, mode, mtime or extra (including DB) files."""
        found = {}
        for p in self.root.rglob('*'):
            st = p.lstat()
            content = (p.readlink() if p.is_symlink() else
                       p.read_bytes() if p.is_file() else None)
            found[p.relative_to(self.root)] = (stat.S_IMODE(st.st_mode),
                                               st.st_mtime_ns, content)
        return found

    def run_cli(self, *args):
        # Forbid startup and network activity even if CLI accidentally catches
        # a sentinel exception and claims success. Keep all real file parsing.
        forbidden = ('orbitfleet.collector.Collector',
                     'orbitfleet.http_ui.make_server',
                     'orbitfleet.actions.ActionEngine',
                     'orbitfleet.journal.Journal',
                     'orbitfleet.transport.request',
                     'orbitfleet.auth.Sessions',
                     'orbitfleet.auth.initialize',
                     'getpass.getpass', 'socket.socket', 'socket.create_connection',
                     'socket.getaddrinfo', 'subprocess.Popen')
        before = self.tree()
        with contextlib.ExitStack() as stack:
            guards = [stack.enter_context(patch(target, side_effect=AssertionError(target)))
                      for target in forbidden]
            stack.enter_context(patch.object(sys, 'argv', ['orbit-fleet', *map(str, args)]))
            stdout, stderr = io.StringIO(), io.StringIO()
            stack.enter_context(contextlib.redirect_stdout(stdout))
            stack.enter_context(contextlib.redirect_stderr(stderr))
            try:
                code = cli.main()
            except SystemExit as exc:
                code = exc.code
            for guard in guards:
                guard.assert_not_called()
        self.assertEqual(self.tree(), before)
        self.assertFalse((self.root / 'audit.sqlite3').exists())
        out = stdout.getvalue() + stderr.getvalue()
        for private in (SECRET, POWER_SECRET, OWNER_PASSWORD, ENDPOINT,
                        'Private fixture label', '192.168.10.2', 'fixture@pve!read',
                        'fixture@pve!power', str(self.root), 'Traceback'):
            self.assertNotIn(private, out)
        return code, out.strip()

    def run_check(self, *args):
        return self.run_cli('--check-config', *args)

    def check_basic(self, *extra):
        return self.run_check('--config', self.file, *extra)

    def test_readonly_accepts_real_config_without_opening_management_files(self):
        self.raw['sites'][0]['management'] = {'tokens': {'power': 'missing.token'}}
        self.write(self.file, json.dumps(self.raw))
        self.assertEqual(self.check_basic(), (0, PASSED))
        self.assertFalse(self.state.exists())

    def test_cli_process_exit_and_message(self):
        # Exercise the entry point in a fresh process, with fail-fast guards so
        # even a regression never connects to a fixture IP or starts listening.
        before = self.tree()
        script = """
import runpy
from unittest.mock import patch
def block(*args, **kwargs):
    raise AssertionError('offline fixture attempted a side effect')
with patch('orbitfleet.collector.Collector', side_effect=block), \
     patch('orbitfleet.http_ui.make_server', side_effect=block), \
     patch('orbitfleet.actions.ActionEngine', side_effect=block), \
     patch('socket.socket', side_effect=block), \
     patch('socket.getaddrinfo', side_effect=block), \
     patch('subprocess.Popen', side_effect=block):
    runpy.run_module('orbitfleet', run_name='__main__', alter_sys=True)
"""
        completed = subprocess.run(
            [sys.executable, '-B', '-c', script, '--config', str(self.file), '--check-config'],
            cwd=SOURCE, capture_output=True, timeout=5, text=True)
        self.assertEqual(completed.returncode, 0)
        self.assertEqual(completed.stdout.strip(), PASSED)
        self.assertEqual(completed.stderr, '')
        self.assertEqual(self.tree(), before)

    def test_invalid_cli_combinations_fail_before_prompt_or_listener(self):
        cases = [
            ((), '--config'),
            (('--demo',), '--config'),
            (('--init-password', '--state-dir', self.state), '--config'),
            (('--config', self.file, '--demo'), 'invalid configuration check arguments'),
            (('--config', self.file, '--managed'), 'managed mode requires'),
            (('--config', self.file, '--state-dir', self.state), 'no management materials'),
            (('--config', self.file, '--port', 9000), '--check-config does not accept --port'),
            (('--config', self.file, '--port', 1023), '--check-config does not accept --port'),
        ]
        for args, message in cases:
            with self.subTest(args=args):
                code, out = self.run_check(*args)
                self.assertEqual(code, 2)
                self.assertIn(message, out)

    def test_parse_errors_redact_arguments_before_check_flag_is_processed(self):
        marker = 'SYNTHETIC_SECRET_MARKER'
        # argparse accepts unambiguous abbreviations by default. Even an
        # ambiguous short prefix should fail safely rather than echo a value.
        for flag in ('--check-config', '--check-co', '--ch', '--c'):
            cases = [
                ('--config', self.file, '--port', marker, flag),
                (flag, '--config', self.file, '--badflag=/' + marker),
                (flag, '--config', self.file, marker),
                (flag + '=' + marker, '--config', self.file),
            ]
            for args in cases:
                with self.subTest(flag=flag, args=args):
                    code, output = self.run_cli(*args)
                    self.assertEqual(code, 2)
                    self.assertNotIn(marker, output)
                    self.assertIn('invalid configuration check arguments', output)

    def test_help_normal_cli_and_unambiguous_abbreviations_remain_supported(self):
        for args in (('--help',), ('--check-config', '--help')):
            with self.subTest(args=args):
                code, output = self.run_cli(*args)
                self.assertEqual(code, 0)
                self.assertIn('check existing local configuration files', output)
        self.assertEqual(self.run_cli('--check-co', '--config', self.file), (0, PASSED))
        # The check flag must actually be an option, not a trailing literal
        # after argparse's end-of-options separator.
        code, output = self.run_cli('--config', self.file, '--', '--check-config')
        self.assertEqual(code, 2)
        self.assertIn('unrecognized arguments:', output)
        self.assertIn('--check-config', output)
        marker = 'SYNTHETIC_SECRET_MARKER'
        code, output = self.run_cli('--check-config', '--config', self.file, '--', marker)
        self.assertEqual(code, 2)
        self.assertNotIn(marker, output)
        self.assertIn('invalid configuration check arguments', output)
        # Non-check invocations retain argparse's normal diagnostics, including
        # the conventional --co abbreviation of --config.
        marker = 'SYNTHETIC_NORMAL_ARGUMENT'
        for config_flag in ('--config', '--co'):
            code, output = self.run_cli(config_flag, self.file, '--port', marker)
            self.assertEqual(code, 2)
            self.assertIn('invalid int value', output)
            self.assertIn(marker, output)

    def test_missing_unsafe_or_malformed_files_return_redacted_failure(self):
        self.assertEqual(self.run_check('--config', self.conf / 'absent.json'), (2, FAILED))
        self.token.unlink()
        self.assertEqual(self.check_basic(), (2, FAILED))
        self.write(self.token, 'fixture@pve!read=' + SECRET, mode=0o644)
        self.assertEqual(self.check_basic(), (2, FAILED))
        self.token.chmod(0o600)
        self.file.chmod(0o644)
        self.assertEqual(self.check_basic(), (2, FAILED))
        self.file.chmod(0o600)
        self.conf.chmod(0o755)
        self.assertEqual(self.check_basic(), (2, FAILED))
        self.conf.chmod(0o700)
        self.write(self.file, '{"private":"' + SECRET + '","bad":')
        self.assertEqual(self.check_basic(), (2, FAILED))
        self.write(self.file, json.dumps(self.raw))
        self.token.unlink()
        self.write(self.conf / 'other.token', 'fixture@pve!read=' + SECRET)
        self.token.symlink_to(self.conf / 'other.token')
        self.assertEqual(self.check_basic(), (2, FAILED))

    def managed_args(self):
        return ('--managed', '--state-dir', self.state,
                '--tls-cert', self.cert, '--tls-key', self.key)

    def test_managed_check_never_creates_missing_state(self):
        self.assertEqual(self.check_basic(*self.managed_args()), (2, FAILED))
        self.assertFalse(self.state.exists())
        self.state.mkdir(mode=0o700)
        self.assertEqual(self.check_basic(*self.managed_args()), (2, FAILED))
        self.assertEqual(list(self.state.iterdir()), [])

    def test_managed_checks_existing_local_credentials_and_tls_material(self):
        openssl = shutil.which('openssl')
        if not openssl:
            self.skipTest('openssl CLI unavailable')
        auth.initialize(self.state, OWNER_PASSWORD)
        subprocess.run(
            [openssl, 'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
             '-keyout', str(self.key), '-out', str(self.cert), '-days', '1',
             '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=10)
        self.key.chmod(0o600)
        self.cert.chmod(0o600)
        # Existing configured management token files must also be loaded.
        self.raw['sites'][0]['management'] = {'tokens': {'power': 'power.token'}}
        self.write(self.file, json.dumps(self.raw))
        self.assertEqual(self.check_basic(*self.managed_args()), (2, FAILED))
        power = self.conf / 'power.token'
        self.write(power, 'fixture@pve!power=' + POWER_SECRET)
        self.assertEqual(self.check_basic(*self.managed_args()), (0, PASSED))
        self.assertEqual({p.name for p in self.state.iterdir()}, {'owner.json'})
        # Leave an existing audit file alone; preflight does not open SQLite.
        self.write(self.state / 'audit.sqlite3', 'fixture-existing-state')
        self.assertEqual(self.check_basic(*self.managed_args()), (0, PASSED))
        self.key.chmod(0o644)
        self.assertEqual(self.check_basic(*self.managed_args()), (2, FAILED))
        self.key.chmod(0o600)
        self.state.chmod(0o755)
        self.assertEqual(self.check_basic(*self.managed_args()), (2, FAILED))
        self.state.chmod(0o700)
        verifier = self.state / 'owner.json'
        verifier.chmod(0o644)
        self.assertEqual(self.check_basic(*self.managed_args()), (2, FAILED))
        verifier.chmod(0o600)
        contents = verifier.read_text()
        self.write(verifier, '{"schema":1,"private":"' + SECRET + '"}')
        self.assertEqual(self.check_basic(*self.managed_args()), (2, FAILED))
        self.write(verifier, contents)
        self.write(self.cert, 'malformed fixture certificate')
        self.assertEqual(self.check_basic(*self.managed_args()), (2, FAILED))


if __name__ == '__main__':
    unittest.main()
