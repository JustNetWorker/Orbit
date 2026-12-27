#!/usr/bin/env python3
"""Build a self-contained, separate Fleet release; no runtime config is read."""
import argparse
import hashlib
import io
from pathlib import Path
import stat
import tempfile
import zipfile

ARCHIVE = "Orbit-Fleet-7.1.1-beta.zip"
APP_FILES = (
    "__init__.py", "__main__.py", "actions.py", "auth.py", "collector.py",
    "config.py", "demo.py", "http_ui.py", "journal.py", "model.py", "transport.py", "inventory.py", "clone_policy.py", "migration_policy.py", "network_policy.py",
    "web/index.html", "web/fleet.js", "web/fleet.css", "web/locale.js",
)
DOC_FILES = ("README.md", "README.ru.md", "examples/config.json")


def read_source(root, relative):
    current = root
    for part in Path(relative).parts:
        current = current / part
        if current.is_symlink():
            raise ValueError(f"Refusing symlink: {relative}")
    if not current.is_file():
        raise FileNotFoundError(relative)
    return current.read_bytes()


def zip_data(members):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED,
                         compresslevel=9) as archive:
        for name, data in sorted(members.items()):
            info = zipfile.ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (stat.S_IFREG | 0o644) << 16
            archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED,
                             compresslevel=9)
    return buf.getvalue()


def build(source, license_path, output):
    app = {f"orbitfleet/{name}": read_source(source, f"orbitfleet/{name}")
           for name in APP_FILES}
    app["__main__.py"] = b"import runpy\nrunpy.run_module('orbitfleet', run_name='__main__')\n"
    pyz = zip_data(app)
    docs = {name: read_source(source, name) for name in DOC_FILES}
    docs["LICENSE"] = read_source(license_path.parent, license_path.name)
    docs["orbit-fleet.pyz"] = pyz
    packed = zip_data(docs)
    filename = output / ARCHIVE
    output.mkdir(parents=True, exist_ok=True)
    files = {"orbit-fleet.pyz": pyz, ARCHIVE: packed}
    files["SHA256SUMS"] = "".join(
        f"{hashlib.sha256(data).hexdigest()}  {name}\n"
        for name, data in sorted(files.items())
    ).encode("ascii")
    # Keep the previous release intact on a write failure. Publish complete
    # files by same-filesystem rename, with the checksums always last.
    with tempfile.TemporaryDirectory(prefix=".fleet-stage-", dir=output) as tmp:
        stage = Path(tmp)
        for name, data in files.items():
            (stage / name).write_bytes(data)
        for name in files:
            (stage / name).replace(output / name)
    return filename


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = Path(__file__).resolve().parent
    parser.add_argument("--out", type=Path, default=source.parent / "release" / "fleet")
    args = parser.parse_args()
    print(build(source, source.parent / "LICENSE", args.out))


if __name__ == "__main__":
    main()
