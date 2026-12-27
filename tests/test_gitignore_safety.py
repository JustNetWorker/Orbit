"""Public repository hygiene for the Fleet filenames in the runtime and guides."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class GitignoreSafety(unittest.TestCase):
    @unittest.skipUnless(shutil.which("git"), "requires git")
    def test_private_runtime_names_are_ignored_but_the_example_is_reviewable(self):
        with tempfile.TemporaryDirectory() as work:
            subprocess.run(["git", "init", "--template=", "-q", work], check=True)
            base = Path(work)
            shutil.copyfile(ROOT / ".gitignore", base / ".gitignore")
            private = [
                "alpha-read.token", "fleet/alpha-read.token", "fleet/power.token",
                "config.json", "fleet/config.json", "my-fleet/config.json",
                "state/owner.json", "state/audit.sqlite3",
                "state/audit.sqlite3-shm", "state/audit.sqlite3-wal", "state/audit.sqlite3.lock",
            ]
            public = ["fleet/examples/config.json", "package.json", "src/demo/fixture.json"]
            for relative in private + public:
                path = base / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"SYNTHETIC_IGNORABLE_CANARY")
            for name in private:
                with self.subTest(path=name):
                    result = subprocess.run(["git", "-C", work, "-c", f"core.excludesFile={os.devnull}", "check-ignore", "-q", name])
                    self.assertEqual(result.returncode, 0)
            for name in public:
                with self.subTest(path=name):
                    result = subprocess.run(["git", "-C", work, "-c", f"core.excludesFile={os.devnull}", "check-ignore", "-q", name])
                    self.assertEqual(result.returncode, 1)
