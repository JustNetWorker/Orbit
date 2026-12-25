#!/usr/bin/env python3
"""Explicit single-file installation. No network, package operations, PVE writes or service restarts."""
from pathlib import Path
import argparse, hashlib, os, stat, sys, tempfile
ROOT=Path(__file__).resolve().parent
NAME='orbit-public.html'
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['install','uninstall'])
    parser.add_argument('--root',default='/',type=Path,help='Existing filesystem root (for packaging/tests).')
    args=parser.parse_args()
    base=args.root.resolve(strict=True)
    directory=base/'usr/share/pve-manager/js'
    if directory.resolve(strict=True)!=directory or not directory.is_dir():
        raise ValueError('Refused: missing stock directory or symlinked path.')
    asset=(ROOT/'dist/orbit.html').read_bytes()
    if not 1024<len(asset)<4_000_000:raise ValueError('Invalid build size.')
    expected=hashlib.sha256(asset).hexdigest()
    manifest=(ROOT/'dist/SHA256SUMS').read_text('ascii').strip()
    if manifest!=expected+'  orbit.html':raise ValueError('Build digest does not match manifest.')
    dst=directory/NAME
    if args.action=='install':
        # link() atomically fails if ANY file (including a broken symlink) already owns the destination.
        with tempfile.NamedTemporaryFile(dir=directory,prefix='.orbit-stage-',delete=True) as stage:
            stage.write(asset);stage.flush();os.fsync(stage.fileno());os.fchmod(stage.fileno(),0o644)
            os.link(stage.name,dst,follow_symlinks=False)
        print(f'Installed {dst}; open /pve2/js/{NAME} over the existing PVE HTTPS origin.')
    else:
        f=dst.lstat()
        if not stat.S_ISREG(f.st_mode) or f.st_size!=len(asset):raise ValueError('Refused: unexpected local file.')
        with os.fdopen(os.open(dst,os.O_RDONLY|os.O_NOFOLLOW),'rb') as current:
            if hashlib.sha256(current.read(len(asset)+1)).hexdigest()!=expected:raise ValueError('Refused: installed file differs.')
            if not os.path.samestat(os.fstat(current.fileno()),dst.lstat()):raise ValueError('File changed during verification.')
            dst.unlink()
        print(f'Removed {dst}; stock Proxmox and other Orbit installations unchanged.')
if __name__=='__main__':
    try: main()
    except (OSError,ValueError) as err: sys.exit(str(err))
