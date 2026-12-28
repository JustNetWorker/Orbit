"""Release boundaries. No network, package manager or existing PVE tree required."""
import base64
import hashlib
from html.parser import HTMLParser
import importlib.util
import json
from pathlib import Path
import re
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('orbit_build', ROOT / 'build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def make_checkout(base):
    (base / 'src').symlink_to(ROOT / 'src', target_is_directory=True)
    for name in ('LICENSE', 'THIRD_PARTY_NOTICES.txt'):
        (base / name).symlink_to(ROOT / name)


class DemoTags(HTMLParser):
    def __init__(self):
        super().__init__()
        self.unsafe = []
        self.policy = ''
        self.scripts = 0

    def handle_starttag(self, name, attrs):
        values = dict(attrs)
        if name == 'meta' and values.get('http-equiv', '').lower() == 'content-security-policy':
            self.policy = values['content']
        if name == 'script':
            self.scripts += 1
        if name in ('base', 'embed', 'iframe', 'object', 'form'):
            self.unsafe.append(name)
        for key, value in attrs:
            if key.startswith('on') or key in ('src', 'srcset', 'action', 'poster', 'ping'):
                self.unsafe.append((key, value))
            if key == 'href' and not (value or '').startswith(('#', 'data:')):
                self.unsafe.append((key, value))


class BuildTests(unittest.TestCase):
    def test_nested_script_strings_do_not_terminate_ancestor(self):
        raw = '</script><div>Пример</div>\u2028\u2029'
        for _ in range(2):
            encoded = build.as_script_string(raw)
            self.assertNotIn('<', encoded)
            self.assertNotIn('\u2028', encoded)
            self.assertNotIn('\u2029', encoded)
            self.assertEqual(json.loads(encoded), raw)
            raw = encoded
        data = {'name': '</script><img src=x>'}
        self.assertNotIn('<', build.script_json(data))
        self.assertEqual(json.loads(build.script_json(data)), data)
        with self.assertRaises(ValueError):
            build.script_json(float('nan'))

    def test_fail_closed_missing_duplicate_marker(self):
        for text in ['none', 'PLACE PLACE']:
            with self.assertRaises(ValueError):
                build.once(text, 'PLACE', 'x')

    def test_reproducible_public_release_without_git_or_private_files(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d)
            make_checkout(base)
            with patch.object(build, 'ROOT', base):
                directory = build.build().parent
                first = {p.name: p.read_bytes() for p in directory.iterdir()}
                # Private sidecars cannot be inputs to a rebuild.
                for name in ('.env', '.git/config', '.ssh/id_rsa', 'history.json', 'config.json'):
                    (base / name).parent.mkdir(exist_ok=True)
                    (base / name).write_bytes(b'test-only-canary')
                build.build()
                second = {p.name: p.read_bytes() for p in directory.iterdir()}
        self.assertEqual(set(first), {'orbit.html', 'orbit-demo.html', 'manifest.json', 'SHA256SUMS'})
        self.assertEqual(first.keys(), second.keys())
        for name, body in first.items():
            with self.subTest(file=name):
                self.assertEqual(body, second[name])
                self.assertNotIn(b'test-only-canary', body)
                self.assertEqual(hashlib.sha256(body).digest(),
                                 hashlib.sha256((ROOT / 'dist' / name).read_bytes()).digest(),
                                 'Run python3 build.py before testing')

    def test_manifest_and_all_three_checksums(self):
        files = build.artifacts()
        manifest = json.loads(files['manifest.json'])
        self.assertEqual(manifest, {
            'version': '6.11.0', 'pve_major': 9, 'asset': 'orbit.html',
            'sha256': hashlib.sha256(files['orbit.html']).hexdigest()
        })
        lines = files.pop('SHA256SUMS').decode('ascii').splitlines()
        self.assertCountEqual(lines, [
            hashlib.sha256(content).hexdigest() + '  ' + name
            for name, content in files.items()
        ])
        release_tag = b'<meta name="orbit-release" content="6.11.0">'
        self.assertEqual(files['orbit.html'].count(release_tag), 1)
        self.assertNotIn(release_tag, files['orbit-demo.html'])

    def test_both_pages_include_licenses_without_external_or_private_material(self):
        for name, text in [('public', build.public_page()), ('demo', build.demo_page())]:
            with self.subTest(page=name):
                self.assertIn('Copyright (c) 2026 JustNetWorker', text)
                self.assertIn('Lucide Icons and Contributors', text)
                self.assertIn('Cole Bemis', text)
                self.assertEqual(text.count('</script>'), 1)
                self.assertNotRegex(text, r'/\* ORBIT_[A-Z_]+ \*/')
                self.assertNotRegex(text, r'(?i)\b(?:https?|wss?|ftp)://(?!www\.w3\.org/2000/svg\b)')
                # Compressed SVG path coordinates can resemble dotted numbers.
                ips = re.findall(r'(?<![.\d])(?:\d{1,3}\.){3}\d{1,3}(?![.\d])', text)
                self.assertEqual([ip for ip in ips if max(map(int, ip.split('.'))) <= 255], [])
                self.assertNotRegex(text, r'(?i)/(?:users|home|root|opt/orbit|etc/pve|\.git|\.ssh|var/log)/')
                self.assertNotRegex(text, r'(?i)BEGIN [ A-Z]*PRIVATE KEY|PVEAPIToken=|PVEAuthCookie=|ssh-(?:rsa|ed25519) ')
                self.assertNotRegex(text, r'(?i)\b(?:[a-z0-9._-]+@(?:pam|pve)|AKIA[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{24,})\b')
                for item in ('/termproxy', 'vncwebsocket', 'messageHandlers', 'SYNTHETIC-NOT-A-REAL-TOKEN',
                             'orbit-smoke.invalid', 'demo@pve', 'test-only-canary'):
                    self.assertNotIn(item, text)

    def test_public_page_keeps_verified_origin_and_has_no_demo_path(self):
        public = build.public_page()
        self.assertIn('/pve2/js/orbit-public.html', public)
        self.assertIn("location.protocol==='https:'", public)
        self.assertIn('window.top===window.self', public)
        self.assertIn('orbit.web.public.language.v1', public)
        self.assertNotIn('orbit-demo.html', public)
        self.assertNotIn('orbit.demo.', public)
        for name in ['wrapper.html', 'desk.html', 'driver-center.js', 'panel.js']:
            for line in build.read(name).splitlines():
                if 'fetch(' not in line:
                    continue
                with self.subTest(module=name, call=line[:60]):
                    self.assertIn("mode:'same-origin'", line)
                    self.assertIn("credentials:'same-origin'", line)
                    self.assertIn("redirect:'error'", line)
                    self.assertIn("cache:'no-store'", line)

    def test_demo_only_allows_the_built_script_and_local_assets(self):
        demo = build.demo_page()
        tags = DemoTags()
        tags.feed(demo)
        self.assertEqual(tags.scripts, 1)
        self.assertEqual(tags.unsafe, [])
        script = demo.split('<script>')[1].split('</script>')[0]
        digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
        directives = [part.strip().split() for part in tags.policy.split(';') if part.strip()]
        rules = {key: values for key, *values in directives}
        self.assertEqual(len(rules), len(directives))
        for name in ('default-src', 'connect-src', 'base-uri', 'form-action'):
            self.assertEqual(rules[name], ["'none'"])
        self.assertEqual(rules['script-src'], [f"'sha256-{digest}'"])
        self.assertNotRegex(script, r'(?i)\b(?:fetch|WebSocket|EventSource|XMLHttpRequest|sendBeacon|WebTransport|'
                                    r'RTCPeerConnection|serviceWorker|postMessage|eval|import)\s*\(')
        self.assertNotRegex(script, r'(?i)\b(?:document\.cookie|indexedDB|window\.opener|parent\.|top\.location)\b')
        for token in ('/api2/', '/pve2/', 'CSRFPreventionToken', 'OrbitVE', 'orbit.theme-studio.',
                      'orbit.web.public.', 'orbit.public.display.', '__ORBIT_NODE__'):
            self.assertNotIn(token, demo)

    def test_build_refuses_symlinked_outputs(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d)
            make_checkout(base)
            elsewhere = base / 'elsewhere'
            elsewhere.mkdir()
            dist = base / 'dist'
            dist.symlink_to(elsewhere, target_is_directory=True)
            with patch.object(build, 'ROOT', base):
                with self.assertRaises(ValueError):
                    build.build()
                self.assertEqual(list(elsewhere.iterdir()), [])
                dist.unlink()
                dist.mkdir()
                (dist / 'orbit.html').symlink_to(elsewhere / 'target')
                with self.assertRaises(ValueError):
                    build.build()
                self.assertFalse((elsewhere / 'target').exists())


if __name__ == '__main__':
    unittest.main()
