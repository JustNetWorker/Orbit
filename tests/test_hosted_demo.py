"""Contract for the public single-page preview; no real PVE environment required."""
import base64
import hashlib
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

from test_build import DemoTags, ROOT


def generate(destination, check=True):
    return subprocess.run([sys.executable, str(ROOT / 'build_pages.py'), str(destination)],
                          check=check, capture_output=True, text=True)


class HostedDemo(unittest.TestCase):
    def test_artifact_is_a_single_deterministic_network_isolated_page(self):
        with tempfile.TemporaryDirectory() as work:
            a, b = [Path(work) / x for x in ('a', 'b')]
            generate(a)
            generate(b)
            self.assertEqual([x.name for x in a.iterdir()], ['index.html'])
            raw = (a / 'index.html').read_bytes()
            self.assertEqual(raw, (b / 'index.html').read_bytes())
            html = raw.decode('utf-8')
            parsed = DemoTags()
            parsed.feed(html)
            self.assertEqual(parsed.unsafe, [])
            self.assertEqual(parsed.scripts, 1)
            script = html.split('<script>', 1)[1].split('</script>', 1)[0]
            digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
            rules = dict((parts[0], parts[1:]) for d in parsed.policy.split(';')
                         if (parts := d.strip().split()))
            self.assertEqual(rules['script-src'], [f"'sha256-{digest}'"])
            for key in ('default-src', 'base-uri', 'connect-src', 'form-action', 'object-src', 'frame-src'):
                self.assertEqual(rules[key], ["'none'"])
            for token in ('localStorage', 'sessionStorage', 'indexedDB', 'document.cookie',
                          'navigator.sendBeacon', 'fetch(', 'XMLHttpRequest', 'WebSocket', 'serviceWorker',
                          '/api2/', 'PVEAuthCookie'):
                self.assertNotIn(token, script)
            self.assertIn('demo-web-01', script)

    def test_refuses_to_mix_with_an_existing_artifact_or_follow_output_symlink(self):
        with tempfile.TemporaryDirectory() as work:
            dest = Path(work) / 'old'
            dest.mkdir()
            (dest / 'private.txt').write_text('test fixture')
            rejected = generate(dest, check=False)
            self.assertEqual(rejected.returncode, 2)
            self.assertIn('Refusing an existing output path', rejected.stderr)
            self.assertEqual([x.name for x in dest.iterdir()], ['private.txt'])
            link = Path(work) / 'linked'
            link.symlink_to(dest, target_is_directory=True)
            self.assertEqual(generate(link, check=False).returncode, 2)
            self.assertFalse((dest / 'index.html').exists())

    def test_both_languages_link_to_preview_and_published_beta(self):
        releases = 'https://github.com/JustNetWorker/Orbit/releases'
        for lang, name in [('ru', 'README.ru.md'), ('en', 'README.md')]:
            with self.subTest(guide=name):
                text = (ROOT / name).read_text()
                self.assertIn(f'](https://justnetworker.github.io/Orbit/#{lang})', text)
                self.assertIn(f']({releases}/tag/v6.10.0-beta)', text)
                for asset in ('orbit-demo.html', 'SHA256SUMS', 'Orbit-Web-6.10.0.zip'):
                    self.assertIn(f']({releases}/download/v6.10.0-beta/{asset})', text)

    def test_demo_checksum_commands_select_only_the_exact_file(self):
        line = 'a' * 64 + '  orbit-demo.html'
        for name in ('README.ru.md', 'README.md'):
            with self.subTest(guide=name):
                text = (ROOT / name).read_text()
                patterns = re.findall(r"grep(?: -E)? '([^']+)' SHA256SUMS [|] (sha256sum|shasum -a 256) -c -", text)
                self.assertCountEqual([command for _, command in patterns], ['sha256sum', 'shasum -a 256'])
                for pattern, _ in patterns:
                    self.assertRegex(line, pattern)
                    for wrong in (line.replace('.html', 'Xhtml'), line + '.bak', line[1:], 'b' + line):
                        self.assertNotRegex(wrong, pattern)
