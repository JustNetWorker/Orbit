# Orbit Web (Native) 6.11.0 candidate · release notes (unpublished)

> **Release gate.** Complete review, synthetic browser and packaging checks, then validate the native handoff on an approved disposable guest before deployment. The public candidate branch provides no installable release.

## Supported migration

The only accepted predecessor is the published [6.10.0-beta](https://github.com/JustNetWorker/Orbit/releases/tag/v6.10.0-beta) `orbit.html`, identical to `dist/orbit.html` at commit `5621b3964eae9d6651daffe1ef6ad42bbb9b4761`. Its SHA-256 is `ea77c8d7ea71ef53da6ed4ff754f46d26b502bc49f258e70d25b3ad8d4e2e0fd`. Pass the independently verified **new** page hash to `--sha256`.

Use `install` only on an absent page. For exact 6.10.0, use `backup` with a unique ID followed by `update` with that ID. A rollback from verified 6.11.0 restores that same 6.10.0 backup byte for byte and retains the backup. Older or locally modified pages are refused. Never remove an existing page to force an update.

The offline test in `tests/test_exact_migration.py` runs the packaged manager against a temporary host layout. It covers backup permissions, edited pages, earlier versions, unsafe or missing backups, and rollback without distribution files. The compressed predecessor stays out of the runtime archive. In a checkout containing the predecessor commit, check both fixture provenance and the pinned digest with this command.

```sh
python3 - <<'PYTHON'
from hashlib import sha256
from lzma import decompress
from pathlib import Path
from subprocess import check_output
expected = "ea77c8d7ea71ef53da6ed4ff754f46d26b502bc49f258e70d25b3ad8d4e2e0fd"
source = check_output(["git", "show", "5621b3964eae9d6651daffe1ef6ad42bbb9b4761:dist/orbit.html"])
fixture = decompress(Path("tests/fixtures/orbit-web-6.10.0.html.xz").read_bytes())
if source != fixture or sha256(source).hexdigest() != expected:
    raise SystemExit("Predecessor mismatch")
print(expected)
PYTHON
```

## Release contents and verification

The prepared installation archive is `Orbit-Web-6.11.0.zip`; it is not GitHub's automatic source ZIP. The release builder produces it alongside `orbit.html`, `orbit-demo.html` and the external `SHA256SUMS` in `release/`. Verify the ZIP against an independently trusted checksum before extracting or running included code. Verify standalone downloads against that same trusted list. For release preparation, use a clean checkout/output directory and stage only those four named files; never publish an entire working directory. The manager validates the HTML against a supplied digest and checks local manifest/file consistency; it does not authenticate its own Python script or independently sign the demo.

The installation ZIP contains only allowlisted files: built HTML, manifest and checksums, the offline manager, documentation and notices. No development sources or tests are required on the host. See the [English quick start](../README.md#quick-start-install-on-a-test-node) or [Russian guide](../README.ru.md).

## Scope

Build outputs, screenshots and browser interactions use synthetic data only. Browser tests use an intercepted fixture; the standalone demo opens the generated file. Installation tests use temporary mock host filesystems. No package installation, hardware changes, live guest actions, authenticated live requests or deployments are part of these tests.

The manager's PVE 9.x gate is not proof of compatibility with every native UI build. Guest power operations additionally require adequate UID, registration time, configuration and observed state evidence. Some guest controls may be unavailable. No live-cluster certification is implied. Native console and power operations require appropriately scoped accounts, normal PVE access and separate real-host evaluation.

The standalone bilingual demo has no authenticated PVE wrapper, request client, remote control or console session. Orbit ships no private host collector or hardware tuning tools. MIT and third-party icon notices are included.
