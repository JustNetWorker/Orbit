"""Atomic no-replace regression: no hard-link publication, even at commit."""
import errno
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('atomic_manager', ROOT/'manage.py')
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class AtomicTest(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name).resolve()
        self.fd=os.open(self.root,os.O_RDONLY|os.O_DIRECTORY)
        self.addCleanup(os.close,self.fd)
        self.dst=self.root/'orbit-public.html'

    def publish(self):
        m.publish(self.fd,self.dst.name,b'complete verified contents',0o644,preserve=())

    def no_stage(self):
        self.assertFalse(list(self.root.glob('.orbit-stage-*')))

    def test_commit_has_exactly_one_link_and_no_stage_name(self):
        real=m.rename_noreplace
        def inspect(fd,src,dst):
            real(fd,src,dst)
            self.assertEqual(self.dst.stat().st_nlink,1)
            self.assertFalse((self.root/src).exists())
            self.assertEqual(self.dst.read_bytes(),b'complete verified contents')
        with patch.object(m,'rename_noreplace',side_effect=inspect) as renamed:
            self.publish()
            renamed.assert_called_once()
        self.no_stage()

    def test_collision_preserves_file_and_dangling_symlink(self):
        for symlink in (False,True):
            if symlink:
                self.dst.symlink_to(self.root/'does-not-exist')
            else:
                self.dst.write_bytes(b'local owner')
            with self.assertRaises(FileExistsError): self.publish()
            if symlink:
                self.assertTrue(self.dst.is_symlink())
                self.assertEqual(self.dst.readlink(),self.root/'does-not-exist')
            else:
                self.assertEqual(self.dst.read_bytes(),b'local owner')
            self.dst.unlink()
            self.no_stage()

    def test_missing_native_symbol_refuses_before_publication(self):
        with patch.object(m.ctypes,'CDLL',return_value=object()):
            with self.assertRaises(OSError): self.publish()
        self.assertFalse(self.dst.exists())
        self.no_stage()

    def test_injected_native_failure_leaves_no_stage_or_destination(self):
        with patch.object(m,'rename_noreplace',side_effect=OSError(errno.EIO,'injected')):
            with self.assertRaises(OSError): self.publish()
        self.assertFalse(self.dst.exists())
        self.no_stage()

    def test_injected_exit_after_native_commit_leaves_complete_destination(self):
        real=m.rename_noreplace
        def commit_then_exit(fd,src,dst):
            real(fd,src,dst)
            raise RuntimeError('interruption after native commit')
        with patch.object(m,'rename_noreplace',side_effect=commit_then_exit):
            with self.assertRaises(RuntimeError): self.publish()
        self.no_stage()
        self.assertEqual(self.dst.read_bytes(),b'complete verified contents')
        self.assertEqual(self.dst.stat().st_nlink,1)
