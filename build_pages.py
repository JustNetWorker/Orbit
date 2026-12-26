#!/usr/bin/env python3
"""Stage just the synthetic Orbit Web preview; never load the PVE panel or Fleet."""
import argparse
from pathlib import Path

from build import demo_page


def stage(target):
    html = demo_page(hosted=True).encode("utf-8")
    # New directory only: don't accidentally publish a prior deployment or config.
    target.mkdir(exist_ok=False)
    with (target / "index.html").open("xb") as stream:
        stream.write(html)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="a new, empty artifact directory")
    args = parser.parse_args()
    try:
        stage(args.destination)
    except FileExistsError:
        parser.exit(2, "Refusing an existing output path; use a new directory.\n")
