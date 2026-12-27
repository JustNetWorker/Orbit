"""Offline release checks. No runtime configuration or credentials used."""
import importlib.util
import io
import re
import subprocess
import sys
from pathlib import Path
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("fleetbuilder", Path(__file__).parents[1] / "build.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class PackageTest(unittest.TestCase):
    def test_release_version_matches_packaged_ui_and_guides(self):
        source = Path(__file__).resolve().parents[1]
        version = "7.2.0-beta"
        filename = f"Orbit-Fleet-{version}.zip"
        with tempfile.TemporaryDirectory() as temp:
            archive = builder.build(source, source.parent / "LICENSE", Path(temp))
            self.assertEqual(archive.name, filename)
            sums = (Path(temp) / "SHA256SUMS").read_text()
            with zipfile.ZipFile(archive) as outer:
                for guide in ("README.md", "README.ru.md"):
                    doc = outer.read(guide).decode("utf-8")
                    self.assertIn(f"# Orbit Fleet · {version}", doc)
                    self.assertIn(f"unzip {filename}", doc)
                    checksum_pattern = doc.split("grep -E '", 1)[1].split("'", 1)[0]
                    self.assertEqual(len(re.findall(checksum_pattern, sums, re.MULTILINE)), 1)
                    self.assertIn(filename.replace(".", r"\."), checksum_pattern)
                    self.assertIn(f"Orbit Fleet {version}", (source.parent / guide).read_text(encoding="utf-8"))
                with zipfile.ZipFile(io.BytesIO(outer.read("orbit-fleet.pyz"))) as inner:
                    html = inner.read("orbitfleet/web/index.html").decode("utf-8")
                    self.assertIn(f"<title>Orbit Fleet {version}</title>", html)
                    self.assertIn("ORBIT • 7.2.0 BETA", html)

    def test_release_contains_only_allowlisted_files_and_is_reproducible(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / "source"
            for name in builder.APP_FILES:
                p = source / "orbitfleet" / name
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text("# synthetic fixture\n")
            for name in ("README.md", "README.ru.md", "examples/config.json"):
                p = source / name
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text("synthetic\n")
            license_path = root / "LICENSE"
            license_path.write_text("synthetic\n")
            (source / "orbitfleet" / "secret.token").write_text("DO_NOT_PACKAGE")
            (source / "config.json").write_text("DO_NOT_PACKAGE")
            a = builder.build(source, license_path, root / "a")
            b = builder.build(source, license_path, root / "b")
            self.assertEqual(a.read_bytes(), b.read_bytes())
            with zipfile.ZipFile(a) as archive:
                self.assertEqual(set(archive.namelist()), {
                    "orbit-fleet.pyz", "README.md", "README.ru.md",
                    "examples/config.json", "LICENSE",
                })
                app = archive.read("orbit-fleet.pyz")
                with zipfile.ZipFile(io.BytesIO(app)) as inner:
                    self.assertEqual(set(inner.namelist()), {"__main__.py"} | {
                        "orbitfleet/" + n for n in builder.APP_FILES
                    })
                self.assertNotIn(b"DO_NOT_PACKAGE", app)
            self.assertEqual((root / "a" / "SHA256SUMS").read_text(),
                             (root / "b" / "SHA256SUMS").read_text())
            self.assertIn(a.name, (root / "a" / "SHA256SUMS").read_text())

    @unittest.skipUnless(sys.platform.startswith("linux"), "uses Linux per-process file-size quota")
    def test_failed_rebuild_keeps_previous_distribution(self):
        source = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / "Выпуск Fleet"
            archive = builder.build(source, source.parent / "LICENSE", output)
            files = [archive, output / "orbit-fleet.pyz", output / "SHA256SUMS"]
            before = {p: p.read_bytes() for p in files}
            # A real per-file quota catches failures writing both an inner
            # application and the (larger) distribution ZIP, with no full disk.
            inner_size = len(before[files[1]])
            self.assertGreater(len(before[archive]), inner_size)
            script = (
                "import resource,runpy,signal,sys;"
                "cap=int(sys.argv.pop(1));sys.argv.pop(0);"
                "signal.signal(signal.SIGXFSZ,signal.SIG_IGN);"
                "resource.setrlimit(resource.RLIMIT_FSIZE,(cap,cap));"
                "runpy.run_path(sys.argv[0],run_name='__main__')"
            )
            for cap in (inner_size // 2, inner_size):
                with self.subTest(cap=cap):
                    proc = subprocess.run([sys.executable, "-B", "-c", script, str(cap),
                                           str(source / "build.py"), "--out", str(output)],
                                          capture_output=True, timeout=15)
                    self.assertNotEqual(proc.returncode, 0)
                    self.assertIn(b"Errno 27", proc.stderr)
                    self.assertEqual({p: p.read_bytes() == before[p] for p in files},
                                     {p: True for p in files})
                    self.assertEqual(set(output.iterdir()), set(files))

    def test_missing_source_fails_before_writing_archive(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            with self.assertRaises((ValueError, FileNotFoundError)):
                builder.build(root, root / "LICENSE", root / "out")
            self.assertFalse((root / "out" / builder.ARCHIVE).exists())

if __name__ == "__main__":
    unittest.main()
