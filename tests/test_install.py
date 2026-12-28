"""No test interacts with a system installation or needs repository history."""
import fcntl
import hashlib
import importlib.util
import io
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("orbit_manager", ROOT / "manage.py")
manager = importlib.util.module_from_spec(spec)
spec.loader.exec_module(manager)

DPKG = ("Package: unrelated\nVersion: 8.0\nDescription: mentions pve-manager\n"
        " Package: pve-manager\n\nPackage: pve-manager\n"
        "Status: install ok installed\nVersion: 9.0.4\n")
OLD = b"synthetic old page" * 100
NEW = b'<meta name="orbit-release" content="6.11.0">' + b"synthetic new page" * 100
DEMO = b"synthetic standalone demo"


def sha(data):
    return hashlib.sha256(data).hexdigest()


class InstallTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name).resolve()
        self.root = self.base / "host"
        self.web = self.root / "usr/share/pve-manager/js"
        self.web.mkdir(parents=True, mode=0o755)
        self.public = self.web / "orbit-public.html"
        self.stock = self.web / "orbit.html"
        self.stock.write_bytes(b"existing unrelated panel")
        self.pve = self.root / "var/lib/dpkg/status"
        self.pve.parent.mkdir(parents=True, mode=0o755)
        self.pve.write_text(DPKG)
        self.pve.chmod(0o644)
        for path in self.root.rglob("*"):
            if path.is_dir():
                path.chmod(0o755)
        self.root.chmod(0o755)
        self.backup = self.root / "var/lib/orbit-web/before-6-10-0.html"
        self.dist = self.base / "release/dist"
        self.dist.mkdir(parents=True)
        self.package()
        # Fast failure-path checks use synthetic files. The packaged end-to-end
        # regression in test_exact_migration.py uses the real predecessor and pin.
        change = patch.object(manager, "RELEASE", self.dist.parent)
        change.start()
        self.addCleanup(change.stop)

    def tearDown(self):
        self.assertEqual(self.stock.read_bytes(), b"existing unrelated panel")
        self.assertFalse(list(self.root.rglob(".orbit-stage-*")))

    def package(self, *, page=NEW, raw=None, **changes):
        manifest = {"version": "6.11.0", "pve_major": 9, "asset": "orbit.html", "sha256": sha(page)}
        manifest.update(changes)
        files = {"orbit.html": page, "orbit-demo.html": DEMO,
                 "manifest.json": raw if raw is not None else json.dumps(manifest).encode()}
        for name, data in files.items():
            (self.dist / name).write_bytes(data)
        sums = "".join(f"{sha(data)}  {name}\n" for name, data in files.items())
        (self.dist / "SHA256SUMS").write_text(sums)

    def invoke(self, action, *, root=None, backup="before-6-10-0", expected=sha(NEW)):
        args = [action]
        if action != "check" or root is not None:
            args += ["--root", str(root if root is not None else self.root)]
        if action in ("backup", "update", "rollback") and backup is not None:
            args += ["--backup", backup]
        if action != "backup" and expected is not None:
            args += ["--sha256", expected]
        with redirect_stdout(io.StringIO()) as output, redirect_stderr(io.StringIO()):
            manager.main(args)
        return output.getvalue()

    def refuse(self, action, **kwargs):
        with self.assertRaises((OSError, ValueError, SystemExit)):
            self.invoke(action, **kwargs)

    def legacy(self, *, save=True):
        change = patch.object(manager, "PREVIOUS", sha(OLD))
        change.start()
        self.addCleanup(change.stop)
        self.public.write_bytes(OLD)
        self.public.chmod(0o644)
        if save:
            self.invoke("backup")

    def test_subprocess_local_check_and_fresh_roundtrip(self):
        cli = self.dist.parent / "manage.py"
        shutil.copyfile(ROOT / "manage.py", cli)

        def run(action, success=True):
            flags = [] if action == "check" else ["--root", str(self.root)]
            cmd = [sys.executable, "-B", str(cli), action, *flags, "--sha256", sha(NEW)]
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
            self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)
            return result.stdout

        self.assertIn("verified", run("check"))
        self.assertIn("absent", run("status"))
        self.assertIn("Installed Orbit 6.11.0.", run("install"))
        self.assertEqual(self.public.read_bytes(), NEW)
        self.assertEqual(stat.S_IMODE(self.public.stat().st_mode), 0o644)
        self.assertIn("Verified Orbit 6.11.0", run("status"))
        self.assertIn("unverified", self.invoke("status", expected=None))
        run("install", False)
        run("uninstall")
        self.assertFalse(self.public.exists())
        self.assertFalse(self.backup.parent.exists())

    def test_explicit_migration_and_rollback_without_distribution(self):
        self.legacy(save=False)
        self.assertIn("Verified Orbit 6.10.0.", self.invoke("status", expected=None))
        with self.assertRaisesRegex(ValueError, r"verified Orbit 6\.11\.0\."):
            self.invoke("uninstall")
        self.refuse("rollback")
        self.refuse("update")
        self.assertFalse(self.backup.parent.exists())
        self.invoke("backup")
        self.assertEqual(self.backup.read_bytes(), OLD)
        self.assertEqual(stat.S_IMODE(self.backup.parent.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(self.backup.stat().st_mode), 0o600)
        self.refuse("backup")
        self.refuse("update", backup="different")
        self.invoke("update")
        self.assertEqual(self.public.read_bytes(), NEW)
        self.refuse("update")
        self.refuse("rollback", expected="0" * 64)
        self.refuse("backup", backup="duplicate")
        self.dist.rename(self.base / "offline")
        self.invoke("rollback")
        self.assertEqual(self.public.read_bytes(), OLD)
        self.assertEqual(self.backup.read_bytes(), OLD)
        self.refuse("rollback")

    def test_check_explicit_root_is_read_only_and_validates_both_sides(self):
        self.assertIn("Host not inspected", self.invoke("check"))
        self.assertIn("Orbit public page absent", self.invoke("check", root=self.root))
        self.assertEqual(list(self.web.iterdir()), [self.stock])
        self.legacy(save=False)
        self.assertIn("Verified Orbit 6.10.0.", self.invoke("check", root=self.root))
        self.assertFalse(self.backup.parent.exists())
        self.pve.write_text(DPKG.replace("9.0.4", "8.0.4"))
        self.refuse("check", root=self.root)
        self.pve.write_text(DPKG)
        self.public.write_bytes(OLD + b"edited")
        self.refuse("check", root=self.root)
        self.assertEqual(self.public.read_bytes(), OLD + b"edited")
        self.assertFalse(self.backup.parent.exists())

    def test_unknown_or_modified_installations_are_never_touched(self):
        self.legacy()
        for data in (b"foreign HTML", OLD + b"edited", NEW + b"edited", DEMO):
            with self.subTest(data=data[:16]):
                self.public.write_bytes(data)
                for action in ("status", "install", "backup", "update", "rollback", "uninstall"):
                    self.refuse(action, backup="other" if action == "backup" else "before-6-10-0")
                    self.assertEqual(self.public.read_bytes(), data)
        self.assertEqual(list(self.backup.parent.iterdir()), [self.backup])
        self.assertEqual(self.backup.read_bytes(), OLD)

    def test_expected_6_10_0_digest_is_pinned_before_migration(self):
        self.assertEqual(manager.PREVIOUS,
                         "ea77c8d7ea71ef53da6ed4ff754f46d26b502bc49f258e70d25b3ad8d4e2e0fd")
        self.public.write_bytes(OLD)
        self.public.chmod(0o644)
        self.refuse("backup")
        self.assertFalse(self.backup.exists())

    def test_independent_sha256_and_manifest_are_both_required(self):
        for bad in (None, "", "0" * 64, sha(NEW).upper(), "0" * 65, manager.PREVIOUS):
            self.refuse("check", expected=bad)
            self.refuse("install", expected=bad)
        self.package(page=NEW + b"changed")  # both local checksums match the modified page
        self.refuse("install")
        self.package(page=OLD)
        self.refuse("install", expected=sha(OLD))  # trusted digest alone lacks the marker
        for changes in ({"pve_major": 8}, {"pve_major": 9.0}, {"version": "7.0"},
                        {"asset": "../orbit.html"}, {"sha256": sha(DEMO)}, {"extra": True},
                        {"raw": b'{"version":"6.11.0","version":"6.11.0"}'}, {"raw": b"{"}):
            with self.subTest(changes=changes):
                self.package(**changes)
                self.refuse("install")
        self.assertFalse(self.public.exists())

    def test_release_checksums_and_paths_reject_mismatch_and_links(self):
        for name in ("orbit.html", "orbit-demo.html", "manifest.json", "SHA256SUMS"):
            with self.subTest(name=name):
                self.package()
                asset = self.dist / name
                asset.write_bytes(asset.read_bytes() + b"tamper")
                self.refuse("check")
                self.package()
                original = self.base / name
                asset.rename(original)
                asset.symlink_to(original)
                self.refuse("check")
                asset.unlink()
                os.link(original, asset)
                self.refuse("install")
                asset.unlink()
        self.package()
        renamed = self.dist.rename(self.base / "dist")
        self.dist.symlink_to(renamed, target_is_directory=True)
        self.refuse("install")
        self.assertFalse(self.public.exists())

    def test_unsupported_unknown_or_ambiguous_pve_is_refused(self):
        for change in ("", "Package: another\nVersion: 9.0.4\n", DPKG + "\n" + DPKG,
                       DPKG.replace("9.0.4", "8.9.9"), DPKG.replace("9.0.4", "10.0.0"),
                       DPKG.replace("9.0.4", "9.invalid"), DPKG.replace("9.0.4", "9.0~beta"),
                       DPKG.replace("9.0.4", "9.0.4-rc1"), DPKG.replace("9.0.4", ""),
                       DPKG.replace("Version: 9.0.4", ""), DPKG + " version-continuation\n",
                       DPKG + "Version : 8.0\n", DPKG + "STATUS: install ok installed\n",
                       DPKG.replace("Status: install ok installed", ""),
                       DPKG.replace("install ok installed", "deinstall ok config-files"),
                       DPKG + "Version: 9.1.1\n", DPKG + "Package: other\n"):
            with self.subTest(change=change):
                self.pve.write_text(change)
                self.refuse("install")
                self.assertFalse(self.public.exists())
        self.pve.write_text(DPKG.replace("9.0.4", "1:9.1.2-1+deb13u1"))
        self.invoke("install")
        self.pve.unlink()
        self.refuse("uninstall")
        self.assertEqual(self.public.read_bytes(), NEW)

    def test_root_layout_never_created_or_redirected(self):
        link = self.base / "host-link"
        link.symlink_to(self.root, target_is_directory=True)
        for root in (link, self.root / "usr/..", "relative"):
            self.refuse("install", root=root)
        for item in (self.pve, self.web, self.web.parent, self.pve.parent):
            with self.subTest(item=item):
                original = self.base / "moved"
                item.rename(original)
                try:
                    self.refuse("install")
                    self.assertFalse(item.exists())
                    item.symlink_to(original, target_is_directory=original.is_dir())
                    self.refuse("install")
                    item.unlink()
                finally:
                    original.rename(item)
        self.web.chmod(0o777)
        self.refuse("install")
        self.assertFalse(self.public.exists())

    def test_refuse_nonregular_and_linked_installed_files(self):
        other = self.base / "outside"
        other.write_bytes(NEW)
        other.chmod(0o644)
        for create in (lambda: self.public.symlink_to(other), lambda: os.link(other, self.public),
                       lambda: self.public.symlink_to(self.base / "missing"),
                       lambda: os.mkfifo(self.public), lambda: self.public.mkdir()):
            create()
            for action in ("install", "uninstall", "rollback", "backup", "update", "status"):
                self.refuse(action)
            if self.public.is_dir():
                self.public.rmdir()
            else:
                self.public.unlink()
        self.assertEqual(other.read_bytes(), NEW)

    def test_backup_rejects_traversal_permissive_directory_and_corruption(self):
        self.legacy(save=False)
        for name in (None, "", "..", "../outside", "/absolute", "a" * 49, "bad.html"):
            self.refuse("backup", backup=name)
        self.assertFalse(self.backup.parent.exists())
        self.backup.parent.mkdir(mode=0o755)
        self.backup.parent.chmod(0o755)
        self.refuse("backup")
        self.backup.parent.chmod(0o700)
        self.invoke("backup")
        self.backup.write_bytes(b"modified")
        self.refuse("update")
        self.assertEqual(self.public.read_bytes(), OLD)
        self.backup.write_bytes(OLD)
        self.invoke("update")
        self.backup.write_bytes(b"modified")
        self.refuse("rollback")
        self.assertEqual(self.public.read_bytes(), NEW)

    def test_backup_link_refused_in_both_directions(self):
        self.legacy()
        external = self.base / "outside"
        self.backup.rename(external)
        self.backup.symlink_to(external)
        self.refuse("backup")
        self.refuse("update")
        self.backup.unlink()
        external.rename(self.backup)
        self.invoke("update")
        os.link(self.backup, external)
        self.refuse("rollback")
        external.unlink()
        priv = self.backup.parent.rename(self.base / "private-backups")
        self.backup.parent.symlink_to(priv, target_is_directory=True)
        self.refuse("rollback")
        self.assertEqual(self.public.read_bytes(), NEW)

    def test_lock_or_failed_atomic_commit_leaves_original_untouched(self):
        self.legacy()
        directory = os.open(self.web, os.O_RDONLY | os.O_DIRECTORY)
        try:
            fcntl.flock(directory, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.refuse("update")
        finally:
            os.close(directory)
        with patch.object(os, "replace", side_effect=OSError("interrupted")) as replace:
            self.refuse("update")
            replace.assert_called_once()
        self.assertEqual(self.public.read_bytes(), OLD)
        self.assertEqual(self.backup.read_bytes(), OLD)

    def edit_while_staging(self, file, data):
        actual_sync = os.fsync

        def edit(fd):
            actual_sync(fd)
            if stat.S_ISREG(os.fstat(fd).st_mode):
                file.write_bytes(data)

        return patch.object(os, "fsync", side_effect=edit)

    def test_concurrent_creation_cannot_be_overwritten(self):
        with self.edit_while_staging(self.public, b"concurrent installation"):
            self.refuse("install")
        self.assertEqual(self.public.read_bytes(), b"concurrent installation")

    def test_concurrent_dpkg_change_aborts_install(self):
        with self.edit_while_staging(self.pve, b"package database updated"):
            self.refuse("install")
        self.assertFalse(self.public.exists())

    def test_concurrent_edit_after_verification_is_preserved(self):
        self.legacy()
        with self.edit_while_staging(self.public, b"local edit"):
            self.refuse("update")
        self.assertEqual(self.public.read_bytes(), b"local edit")
        self.assertEqual(self.backup.read_bytes(), OLD)

    def test_concurrent_backup_damage_aborts_update(self):
        self.legacy()
        with self.edit_while_staging(self.backup, b"corrupted"):
            self.refuse("update")
        self.assertEqual(self.public.read_bytes(), OLD)
        self.assertEqual(self.backup.read_bytes(), b"corrupted")


if __name__ == "__main__":
    unittest.main()
