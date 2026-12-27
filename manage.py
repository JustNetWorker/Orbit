#!/usr/bin/env python3
"""Manage only Orbit's standalone public page. No network or service operations."""
import argparse
import ctypes
import errno
import fcntl
import hashlib
import json
import os
import re
import secrets
import stat
import sys
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

RELEASE = Path(__file__).resolve().parent
PUBLIC = "orbit-public.html"
WEB_DIR = "usr/share/pve-manager/js"
BACKUPS = "var/lib/orbit-web"
VERSION = "6.10.0"
PREVIOUS_VERSION = "6.9.3"
# Exact intended 6.9.3 candidate dist/orbit.html at 150e3c659fe9c4a4e637dfee78b090bd0d124756.
# Publication must verify that the predecessor was published with these identical bytes.
PREVIOUS = "2b90379213cd2ff47cfc2878a7985ab05dd470e72f8e90711855c8fc39af4d2c"
MARKER = f'<meta name="orbit-release" content="{VERSION}">'.encode("ascii")
MAX_PAGE = 4_000_000


def digest(data):
    return hashlib.sha256(data).hexdigest()


def trusted_owner(info):
    return info.st_uid in {0, os.geteuid()} and not (info.st_mode & 0o022)


@contextmanager
def directory(root, relative, *, private=False, create=False, packaged=False):
    """Pin each component by fd. Never create PVE paths or follow a symlink."""
    if not root.is_absolute() or ".." in root.parts or root.anchor != "/":
        raise ValueError("Use an absolute, canonical root without '..' or symlinks.")
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open("/", flags)
    try:
        # Ancestors of a mock root may include /tmp. Check ownership from root down.
        parts = (*root.parts[1:], *relative.split("/"))
        for index, name in enumerate(parts, 1):
            if create and index == len(parts):
                try:
                    os.mkdir(name, 0o700, dir_fd=fd)
                    os.fsync(fd)
                except FileExistsError:
                    pass
            child = os.open(name, flags, dir_fd=fd)
            os.close(fd)
            fd = child
            if not packaged and index >= len(root.parts) - 1 and not trusted_owner(os.fstat(fd)):
                raise ValueError(f"Untrusted directory owner or permissions: {name}")
        if private and stat.S_IMODE(os.fstat(fd).st_mode) != 0o700:
            raise ValueError("Backup directory must have mode 0700.")
        yield fd
    finally:
        os.close(fd)


def fingerprint(info):
    return (info.st_dev, info.st_ino, info.st_nlink, info.st_size,
            info.st_ctime_ns, info.st_mtime_ns)


@dataclass(frozen=True)
class Snapshot:
    """Use only while the owning directory is open."""
    fd: int
    name: str
    data: bytes
    info: os.stat_result

    def recheck(self):
        current = os.stat(self.name, dir_fd=self.fd, follow_symlinks=False)
        if fingerprint(current) != fingerprint(self.info):
            raise ValueError(f"{self.name} changed during verification.")


def read_file(fd, name, limit=MAX_PAGE, *, mode=None, packaged=False):
    before = os.stat(name, dir_fd=fd, follow_symlinks=False)
    if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_size > limit:
        raise ValueError(f"Expected a single regular file of bounded size: {name}")
    if not packaged and not trusted_owner(before):
        raise ValueError(f"Untrusted owner or permissions: {name}")
    if mode is not None and stat.S_IMODE(before.st_mode) != mode:
        raise ValueError(f"Expected {name} mode {mode:04o}.")
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(name, flags, dir_fd=fd), "rb") as stream:
        if fingerprint(os.fstat(stream.fileno())) != fingerprint(before):
            raise ValueError(f"{name} changed while opening.")
        data = stream.read(before.st_size + 1)
        after = os.fstat(stream.fileno())
        if len(data) != before.st_size or fingerprint(after) != fingerprint(before):
            raise ValueError(f"{name} changed while reading.")
    snapshot = Snapshot(fd, name, data, before)
    snapshot.recheck()
    return snapshot


def pve_version(status):
    """Require one unambiguous record in the local dpkg status database."""
    records = []
    for paragraph in status.replace(b"\r\n", b"\n").split(b"\n\n"):
        if b"pve-manager" not in paragraph:
            continue
        fields = {b"package": [], b"version": [], b"status": []}
        active = None
        for line in paragraph.splitlines():
            if not line:
                continue
            if line.startswith((b" ", b"\t")):
                # Descriptions can span lines. Identity fields cannot.
                if active in fields or active is None:
                    raise ValueError("Ambiguous dpkg field continuation.")
                continue
            key, sep, value = line.partition(b":")
            active = key.lower()
            if not sep or not re.fullmatch(rb"[a-z0-9-]+", active):
                raise ValueError("Malformed dpkg status record.")
            if active in fields:
                fields[active].append(value.strip(b" \t"))
        if b"pve-manager" in fields[b"package"]:
            records.append(fields)
    if len(records) != 1 or records[0][b"package"] != [b"pve-manager"]:
        raise ValueError("Expected exactly one local pve-manager package.")
    versions = records[0][b"version"]
    if records[0][b"status"] != [b"install ok installed"] or len(versions) != 1:
        raise ValueError("Unknown or incomplete pve-manager installation.")
    version = versions[0].decode("ascii")
    supported = r"(?:[0-9]+:)?9\.[0-9]+(?:\.[0-9]+)*(?:-[0-9]+)?(?:\+[A-Za-z0-9][A-Za-z0-9.]*)?"
    if not re.fullmatch(supported, version):
        raise ValueError("Only a locally installed pve-manager 9.x release is supported.")
    return version


def unique_object(items):
    result = dict(items)
    if len(result) != len(items):
        raise ValueError("Duplicate manifest key.")
    return result


def verified_page(expected):
    """Authenticate orbit.html against the operator's independent digest."""
    with directory(RELEASE, "dist", packaged=True) as fd:
        page = read_file(fd, "orbit.html", packaged=True).data
        demo = read_file(fd, "orbit-demo.html", packaged=True).data
        raw = read_file(fd, "manifest.json", 1024, packaged=True).data
        sums = read_file(fd, "SHA256SUMS", 1024, packaged=True).data.decode("ascii")
    if digest(page) != expected or len(page) < 1024 or MARKER not in page:
        raise ValueError(f"Orbit {VERSION} page does not match the trusted --sha256 or release marker.")
    manifest = json.loads(raw.decode("ascii"), object_pairs_hook=unique_object)
    if (manifest != {"version": VERSION, "pve_major": 9, "asset": "orbit.html", "sha256": expected}
            or type(manifest["pve_major"]) is not int):
        raise ValueError("Unexpected release, PVE compatibility or checksum in manifest.json.")
    files = {"orbit.html": page, "orbit-demo.html": demo, "manifest.json": raw}
    lines = [f"{digest(blob)}  {name}" for name, blob in files.items()]
    if sorted(sums.splitlines()) != sorted(lines):
        raise ValueError("SHA256SUMS does not match the release files.")
    return page


def rename_noreplace(fd, source, destination):
    """Atomically rename inside the pinned directory, refusing any existing name."""
    # Do not emulate this with link+unlink or check+rename: a crash or race
    # would expose a multi-link/overwritten destination. Linux is the target;
    # Darwin's equivalent supports local tests. All other systems fail closed.
    if sys.platform.startswith("linux"):
        symbol, flag = "renameat2", 1  # Linux RENAME_NOREPLACE
    elif sys.platform == "darwin":
        symbol, flag = "renameatx_np", 0x00000004  # Darwin RENAME_EXCL
    else:
        raise OSError(errno.ENOSYS, "Atomic no-replace rename unavailable on this OS.")
    try:
        native = getattr(ctypes.CDLL(None, use_errno=True), symbol)
    except (AttributeError, OSError) as exc:
        raise OSError(errno.ENOSYS, "Atomic no-replace rename unavailable.") from exc
    native.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int,
                       ctypes.c_char_p, ctypes.c_uint]
    native.restype = ctypes.c_int
    if native(fd, os.fsencode(source), fd, os.fsencode(destination), flag) != 0:
        code = ctypes.get_errno() or errno.EIO
        if code in {errno.ENOSYS, errno.EINVAL, errno.EOPNOTSUPP, errno.ENOTSUP}:
            raise OSError(code, "Atomic no-replace rename unavailable on this filesystem.",
                          destination)
        raise OSError(code, os.strerror(code), destination)


def publish(fd, name, data, mode, *, preserve, replace=None):
    """Stage next to the target, sync, then commit with one atomic operation."""
    temp = ".orbit-stage-" + secrets.token_hex(16)
    flags = os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_WRONLY
    with os.fdopen(os.open(temp, flags, 0o600, dir_fd=fd), "wb") as stream:
        try:
            stream.write(data)
            stream.flush()
            os.fchmod(stream.fileno(), mode)
            os.fsync(stream.fileno())
            staged = read_file(fd, temp, mode=mode)
            if staged.data != data or not os.path.samestat(staged.info, os.fstat(stream.fileno())):
                raise ValueError("Staging verification failed.")
            for source in preserve:
                source.recheck()
            if replace is None:
                # A concurrent creation, including a dangling symlink, must win.
                rename_noreplace(fd, temp, name)
            else:
                replace.recheck()
                os.replace(temp, name, src_dir_fd=fd, dst_dir_fd=fd)
        finally:
            try:
                info = os.stat(temp, dir_fd=fd, follow_symlinks=False)
            except FileNotFoundError:
                pass
            else:
                if os.path.samestat(info, os.fstat(stream.fileno())):
                    os.unlink(temp, dir_fd=fd)
    os.fsync(fd)


def migrate(args, current, page, package):
    """Keep both files pinned for the duration of a backup, update or rollback."""
    name = f"{args.backup}.html"
    create = args.action == "backup"
    with directory(args.root, BACKUPS, private=True, create=create) as fd:
        if create:
            publish(fd, name, current.data, 0o600, preserve=(package, current))
            print(f"Backed up Orbit {PREVIOUS_VERSION} to /{BACKUPS}/{name}.")
            return
        backup = read_file(fd, name, mode=0o600)
        if digest(backup.data) != PREVIOUS:
            raise ValueError(f"Backup does not match Orbit {PREVIOUS_VERSION}.")
        update = args.action == "update"
        data = page if update else backup.data
        publish(current.fd, PUBLIC, data, 0o644, replace=current, preserve=(package, backup))
        operation = (f"Updated Orbit {PREVIOUS_VERSION} to {VERSION}" if update
                     else f"Restored Orbit {PREVIOUS_VERSION}")
        print(f"{operation}. Retained /{BACKUPS}/{name}.")


def run(args):
    action = args.action
    page = None
    if action in ("check", "install", "update"):
        page = verified_page(args.sha256)
        if action == "check":
            print(f"Orbit {VERSION} bundle verified locally. Target PVE 9.x.")
            if args.root is None:
                print("Host not inspected.")
                return
            action = "status"
    args.root = args.root or Path("/")
    with directory(args.root, WEB_DIR) as fd, directory(args.root, "var/lib/dpkg") as db:
        # Serialize manager operations without a lock file in the PVE webroot.
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("Another Orbit manager is active.") from None
        package = read_file(db, "status", 64 * 1024 * 1024)
        version = pve_version(package.data)
        try:
            os.stat(PUBLIC, dir_fd=fd, follow_symlinks=False)
        except FileNotFoundError:
            if action == "status":
                print(f"pve-manager {version}. Orbit public page absent.")
            elif action == "install":
                publish(fd, PUBLIC, page, 0o644, preserve=(package,))
                print(f"Installed Orbit {VERSION}. Open /pve2/js/{PUBLIC} over HTTPS.")
            else:
                raise ValueError("No public Orbit installation.") from None
            return
        if action == "install":
            raise ValueError("Public page already exists. Install never overwrites it.")

        current = read_file(fd, PUBLIC, mode=0o644)
        checksum = digest(current.data)
        old = checksum == PREVIOUS
        if action in ("backup", "update") and not old:
            raise ValueError(f"Only the exact pinned {PREVIOUS_VERSION} may be backed up or updated.")
        if action in ("rollback", "uninstall") and old:
            raise ValueError(f"Rollback and uninstall require verified Orbit {VERSION}.")
        if not old:
            if MARKER not in current.data or len(current.data) < 1024:
                raise ValueError("Unknown or modified installation.")
            if action == "status" and args.sha256 is None:
                print(f"pve-manager {version}. Orbit page unverified. Supply trusted --sha256.")
                return
            if checksum != args.sha256:
                raise ValueError("Unknown or modified installation. Check the trusted --sha256.")
        if action == "status":
            print(f"pve-manager {version}. Verified Orbit {PREVIOUS_VERSION if old else VERSION}.")
        elif action in ("backup", "update", "rollback"):
            migrate(args, current, page, package)
        elif action == "uninstall":
            package.recheck()
            current.recheck()
            os.unlink(PUBLIC, dir_fd=fd)
            os.fsync(fd)
            print(f"Removed only {PUBLIC}. Backups retained.")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("action", choices=["check", "status", "install", "backup", "update",
                                           "rollback", "uninstall"],
                        help="check verifies the release (and the host only with --root). "
                             f"backup saves known {PREVIOUS_VERSION} before update.")
    parser.add_argument("--root", type=Path,
                        help="Canonical filesystem root of a mock PVE (default / except for check).")
    parser.add_argument("--sha256", help=f"Trusted {VERSION} orbit.html digest obtained independently.")
    parser.add_argument("--backup", metavar="ID", help=f"Local {PREVIOUS_VERSION} backup ID, e.g. before-6-9-3.")
    args = parser.parse_args(argv)
    if args.action in ("backup", "update", "rollback"):
        if not re.fullmatch("[a-z0-9][a-z0-9_-]{0,47}", args.backup or ""):
            parser.error("--backup must be an ID matching [a-z0-9][a-z0-9_-]{0,47}.")
    elif args.backup is not None:
        parser.error("--backup only applies to backup, update and rollback.")
    if args.sha256 is not None and args.action == "backup":
        parser.error(f"backup accepts only the built-in pinned {PREVIOUS_VERSION} digest, omit --sha256.")
    if args.sha256 is not None or args.action not in ("status", "backup"):
        if not re.fullmatch("[0-9a-f]{64}", args.sha256 or "") or args.sha256 == PREVIOUS:
            parser.error(f"Supply an independent --sha256 for {VERSION} orbit.html (64 lowercase hex).")
    run(args)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as err:
        sys.exit(f"Orbit manager: {err}")
