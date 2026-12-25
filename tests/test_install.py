import os, sys, tempfile, unittest, subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class InstallTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.dir=self.root/'usr/share/pve-manager/js'
        self.dir.mkdir(parents=True)
        self.file=self.dir/'orbit-public.html'
    def run_cmd(self, cmd='install'):
        return subprocess.run([sys.executable,str(ROOT/'manage.py'),cmd,'--root',str(self.root)],capture_output=True)
    def test_roundtrip_leaves_old_panel_intact(self):
        old=self.dir/'orbit.html';old.write_bytes(b'old-panel')
        self.assertEqual(self.run_cmd().returncode,0)
        self.assertEqual(self.file.read_bytes(),(ROOT/'dist/orbit.html').read_bytes())
        self.assertNotEqual(self.run_cmd().returncode,0)
        self.assertEqual(self.run_cmd('uninstall').returncode,0)
        self.assertEqual(old.read_bytes(),b'old-panel')
        self.assertFalse(self.file.exists())
    def test_never_overwrite_delete_unknown_files(self):
        self.file.write_bytes(b'local edits')
        for action in ('install','uninstall'):
            self.assertNotEqual(self.run_cmd(action).returncode,0)
            self.assertEqual(self.file.read_bytes(),b'local edits')
    def test_symlink_refused(self):
        other=self.root/'other';other.write_bytes(b'private')
        self.file.symlink_to(other)
        for action in ('install','uninstall'):self.assertNotEqual(self.run_cmd(action).returncode,0)
        self.assertEqual(other.read_bytes(),b'private')
        self.assertTrue(self.file.is_symlink())
    def test_missing_pve_layout_not_created(self):
        self.dir.rmdir()
        self.assertNotEqual(self.run_cmd().returncode,0)
        self.assertFalse(self.dir.exists())
if __name__=='__main__':unittest.main()
