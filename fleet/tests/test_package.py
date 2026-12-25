"""Offline release checks. No runtime configuration or credentials used."""
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("fleetbuilder", Path(__file__).parents[1] / "build.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class PackageTest(unittest.TestCase):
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

    def test_missing_source_fails_before_writing_archive(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            with self.assertRaises((ValueError, FileNotFoundError)):
                builder.build(root, root / "LICENSE", root / "out")
            self.assertFalse((root / "out" / builder.ARCHIVE).exists())

if __name__ == "__main__":
    unittest.main()
