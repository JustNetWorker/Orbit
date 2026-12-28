#!/usr/bin/env python3
"""Build standalone Orbit pages and their local release manifest (Python 3.9+)."""
import base64
import hashlib
import json
import os
import stat
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VERSION = "6.11.0"
PVE_MAJOR = 9


def read(name):
    return (ROOT / "src" / name).read_text(encoding="utf-8")


def once(source, marker, replacement):
    if source.count(marker) != 1:
        raise ValueError(f"Expected exactly one {marker}")
    return source.replace(marker, replacement)


def script_json(value):
    """JSON valid inside a script even when a nested string contains </script>."""
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            .replace("<", r"\u003c").replace("\u2028", r"\u2028").replace("\u2029", r"\u2029"))


def as_script_string(source):
    return script_json(source)


def with_license(html):
    # The pages are also individually distributable, without the release folder.
    notices = "\n".join((ROOT / name).read_text(encoding="utf-8")
                        for name in ("LICENSE", "THIRD_PARTY_NOTICES.txt"))
    if "--" in notices:
        raise ValueError("Invalid license comment")
    return once(html, "</body>", "<!--\n" + notices + "\n-->\n</body>")


def public_page():
    settings = read("settings.js")
    desk = once(read("desk.html"), "/* ORBIT_RELEASE_CSS */", read("driver-center.css"))
    desk = once(desk, "/* ORBIT_DESK_LOCALE */", """\
const locale = parent.OrbitVE?.locale === 'en' ? 'en' : 'ru';
const tr = (ru, en) => locale === 'en' ? en : ru;
document.documentElement.lang = locale;""")
    modules = [settings, read("theme-studio.js"), read("driver-center.js")]
    desk = once(desk, "/* ORBIT_RELEASE_MODULES */", ";\n".join(modules) + ";")
    panel = once(read("panel.js"), "/* ORBIT_PANEL_CSS */", as_script_string(read("panel.css")))
    panel = once(panel, "/* ORBIT_DESK_HTML */", as_script_string(desk))
    out = once(read("wrapper.html"), "/* ORBIT_SETTINGS_SOURCE */", settings)
    out = once(out, "/* ORBIT_LOCALE_SOURCE */", read("locale.js"))
    out = once(out, "/* ORBIT_MOBILE_CSS */", read("mobile.css"))
    mobile = read("mobile-guest.js") + "\n" + read("mobile.js")
    out = once(out, "/* ORBIT_MOBILE_SOURCE */", mobile)
    return with_license(once(out, "/* ORBIT_PANEL_SOURCE */", as_script_string(panel)))


def demo_page(*, hosted=False):
    # Keep the demo dependency graph disjoint from the authenticated PVE wrapper.
    demo = once(read("demo/index.html"), "/* ORBIT_DEMO_CSS */", read("demo/style.css"))
    data = json.loads(read("demo/fixture.json"))
    demo = once(demo, "/* ORBIT_DEMO_FIXTURE */", script_json(data))
    # Select a storage adapter at build time instead of shipping two code paths.
    # Preserve the existing standalone release bytes when hosted=False.
    prefs = "demo/preference-pages.js" if hosted else "demo/preference-offline.js"
    logic = once(read("demo/demo.js"), "/* ORBIT_DEMO_PREFS */", read(prefs))
    logic = once(logic, "/* ORBIT_DEMO_PREFACE */",
                 "  // Hosted preview: all changes are tab-only." if hosted else
                 "  // Only these two, deliberately separate demo preferences can survive a reload.")
    hosted_labels = read("demo/labels-pages.js") if hosted else ""
    logic = once(logic, "/* ORBIT_DEMO_SCOPE_LABELS */", hosted_labels)
    demo = once(demo, "/* ORBIT_DEMO_JS */", logic)
    if demo.count("<script>") != 1 or demo.count("</script>") != 1:
        raise ValueError("Demo must contain just one self-contained script")
    script = demo.split("<script>", 1)[1].split("</script>", 1)[0].encode("utf-8")
    digest = base64.b64encode(hashlib.sha256(script).digest()).decode("ascii")
    demo = once(demo, "script-src 'unsafe-inline'", f"script-src 'sha256-{digest}'")
    return with_license(demo)


def artifacts():
    public = public_page().encode("utf-8")
    manifest = {
        "version": VERSION,
        "pve_major": PVE_MAJOR,
        "asset": "orbit.html",
        "sha256": hashlib.sha256(public).hexdigest(),
    }
    files = {
        "orbit.html": public,
        "orbit-demo.html": demo_page().encode("utf-8"),
        "manifest.json": (json.dumps(manifest, indent=2) + "\n").encode("ascii"),
    }
    checksums = "".join(f"{hashlib.sha256(body).hexdigest()}  {name}\n"
                        for name, body in files.items())
    files["SHA256SUMS"] = checksums.encode("ascii")
    return files


def write_outputs(dest, files):
    """Replace only the named outputs. Never write into a linked destination."""
    dest.mkdir(exist_ok=True)
    if dest.is_symlink() or not dest.is_dir():
        raise ValueError(f"Refusing a linked output directory: {dest}")
    for name in files:
        target = dest / name
        try:
            info = target.lstat()
        except FileNotFoundError:
            continue
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError(f"Expected a single regular output file: {name}")
    for name, content in files.items():
        target = dest / name
        with tempfile.NamedTemporaryFile(dir=dest, prefix=".build-", delete=False) as out:
            staged = Path(out.name)
            try:
                out.write(content)
                out.flush()
                os.fchmod(out.fileno(), 0o644)
                os.replace(staged, target)
            finally:
                staged.unlink(missing_ok=True)


def build():
    dest = ROOT / "dist"
    write_outputs(dest, artifacts())
    return dest / "orbit.html"


if __name__ == "__main__":
    print(build())
