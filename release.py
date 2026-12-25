#!/usr/bin/env python3
"""Package reviewed local binaries, manager, notices and documentation. No Git walks."""
import argparse
import hashlib
from io import BytesIO
from pathlib import Path
import sys
import zipfile

import build

ROOT = Path(__file__).resolve().parent
NAME = f"Orbit-Web-{build.VERSION}"
DOCS = (
    "README.md", "README.ru.md", "LICENSE", "THIRD_PARTY_NOTICES.txt",
    "docs/RELEASE.md", "docs/preview.png", "docs/overview-ru-mobile.png",
    "docs/overview-en.png", "docs/overview-en-mobile.png", "docs/monitor-en.png",
    "docs/demo-en.png", "docs/demo-ru-mobile.png", "docs/demo-monitor-en.png",
    "docs/demo-drivers-ru-mobile.png",
)


def reviewed_file(relative):
    path = ROOT / relative
    if path.resolve(strict=True) != path or not path.is_file() or path.stat().st_nlink != 1:
        raise ValueError(f"Expected a single regular release file: {relative}")
    return path.read_bytes()


def contents():
    # Build inputs are never collected by recursive globbing. A local config,
    # credentials, build history or an extra file in dist cannot enter this ZIP.
    assets = build.artifacts()
    for name, body in assets.items():
        relative = f"dist/{name}"
        if reviewed_file(relative) != body:
            raise ValueError(f"{relative} is stale or modified. Review it and run python3 build.py.")
        yield relative, body
    for relative in ("manage.py", *DOCS):
        yield relative, reviewed_file(relative)


def archive():
    output = BytesIO()
    with zipfile.ZipFile(output, "w") as bundle:
        for relative, data in contents():
            entry = zipfile.ZipInfo(f"{NAME}/{relative}", (1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            # PNGs are already compressed.
            method = zipfile.ZIP_STORED if relative.endswith(".png") else zipfile.ZIP_DEFLATED
            bundle.writestr(entry, data, compress_type=method)
    return output.getvalue()


def package(check=False):
    data = archive()
    filename = NAME + ".zip"
    # Distribute the standalone pages alongside the installation ZIP. Use
    # precisely the bytes in the audited ZIP so the external hashes attest the
    # actual downloadable files, not potentially changed sources.
    with zipfile.ZipFile(BytesIO(data)) as bundle:
        public = bundle.read(f"{NAME}/dist/orbit.html")
        demo = bundle.read(f"{NAME}/dist/orbit-demo.html")
    files = {filename: data, "orbit.html": public, "orbit-demo.html": demo}
    lines = [f"{hashlib.sha256(body).hexdigest()}  {name}" for name, body in files.items()]
    files["SHA256SUMS"] = ("\n".join(lines) + "\n").encode("ascii")
    if check:
        for name, content in files.items():
            if reviewed_file("release/" + name) != content:
                raise ValueError(f"release/{name} differs from the current release.")
    else:
        build.write_outputs(ROOT / "release", files)
    return lines[0]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify without writing files.")
    options = parser.parse_args()
    try:
        print(package(options.check))
    except (OSError, ValueError) as error:
        sys.exit(f"Release: {error}")
