"""Simulate abrupt process exit at publication, confined to a temporary directory."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

MANAGER = Path(__file__).resolve().parents[1] / "manage.py"
PUBLISH_THEN_EXIT = """
import importlib.util
import os
import sys
spec = importlib.util.spec_from_file_location('crash_fixture_manager', sys.argv[1])
m = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = m
spec.loader.exec_module(m)
# Immediately after the commit system call returns, exit without finally,
# destructors, or Python cleanup. Old link+unlink and new atomic rename
# both reach this boundary, so the regression fails on the original code.
def interrupt_after(function):
    def interrupted(*args, **kwargs):
        function(*args, **kwargs)
        os._exit(73)
    return interrupted
if hasattr(m, 'rename_noreplace'):
    m.rename_noreplace = interrupt_after(m.rename_noreplace)
else:
    m.os.link = interrupt_after(m.os.link)
fd = os.open(sys.argv[2], os.O_RDONLY | os.O_DIRECTORY)
m.publish(fd, 'published.html', b'complete payload', 0o644, preserve=())
"""

class CrashTests(unittest.TestCase):
    def test_interruption_after_publication_leaves_readable_single_link(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            proc = subprocess.run([sys.executable, "-I", "-B", "-c", PUBLISH_THEN_EXIT,
                                   str(MANAGER), folder], capture_output=True, timeout=10)
            self.assertEqual(proc.returncode, 73, proc.stderr.decode())
            target = root / "published.html"
            self.assertEqual(target.read_bytes(), b"complete payload")
            self.assertEqual(target.stat().st_nlink, 1)
            self.assertEqual(list(root.glob(".orbit-stage-*")), [])

if __name__ == '__main__':
    unittest.main()
