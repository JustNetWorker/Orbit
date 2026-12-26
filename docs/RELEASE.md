# Orbit Web (Native) 6.9.2 beta · release notes

## What changed

- On the Native guest overview, combine exact node and tag filters with type, status and text. Counts cover only the guests visible to the current account, not the whole cluster. Filters do not add API requests or persist guest identifiers.
- Missing or malformed resource readings are not interpreted as zero. Incomplete samples are not presented as complete totals. Permission errors and slow responses have dedicated fixture coverage.
- This is the **Native Web** beta. It does not install, upgrade, migrate or bundle **Fleet**. The synthetic standalone and hosted demos are not the authenticated native panel or a substitute for live PVE testing.

## Supported migration

The only accepted predecessor is the unmodified public **6.9.1** `dist/orbit.html` in commit `b581e1f53a0340a96b1bf81f10cb5cd0e73d0a59`. Its SHA-256 is `c94a23f95da7c93405587f21a3931184b2102e27c8c73f627ec4c93f5481b8a8`. That is **not** the 6.9.2 hash passed to `--sha256`; obtain the new hash independently for the exact bundle you intend to use.

On an absent page, use `install`; on verified 6.9.1, use `backup` under a unique ID, then `update` with that ID. A rollback from verified 6.9.2 restores that same 6.9.1 backup byte for byte and retains the backup. The manager refuses older, customized or otherwise unrecognized installations with the trusted candidate hash. Do not delete, rename or loosen permissions on an existing page to force an update.

The offline release gate (`tests/test_exact_migration.py`) exercises the **packaged manager**, both actual HTML files, a mock PVE filesystem, backup permissions, edited-page and missing/unsafe-backup refusal, and rollback without the distribution files. The test-only compressed predecessor is never shipped in the runtime archive. Maintainers with the historical Git object can check its provenance independently, without a network or a host:

```sh
git show b581e1f53a0340a96b1bf81f10cb5cd0e73d0a59:dist/orbit.html | sha256sum
xz -dc tests/fixtures/orbit-web-6.9.1.html.xz | sha256sum
```

Both outputs must match the pinned **old** digest above. Use the trusted external release checksum list for the **new** ZIP and page. Withhold installation if trustworthy checksums for both are unavailable.

## Release contents and verification

The prepared installation archive is `Orbit-Web-6.9.2.zip`; it is not GitHub's automatic source ZIP. The release builder produces it alongside `orbit.html`, `orbit-demo.html` and the external `SHA256SUMS` in `release/`. Verify the ZIP against an independently trusted checksum before extracting or running included code. Verify standalone downloads against that same trusted list. For release preparation, use a clean checkout/output directory and stage only those four named files; never publish an entire working directory. The manager validates the HTML against a supplied digest and checks local manifest/file consistency; it does not authenticate its own Python script or independently sign the demo.

The installation ZIP contains only allowlisted files: built HTML, manifest and checksums, the offline manager, documentation and notices. No development sources or tests are required on the host. See the [English quick start](../README.md#quick-start-install-on-a-test-node) or [Russian guide](../README.ru.md).

## Scope

Build outputs, screenshots and browser interactions use synthetic data only. Browser tests use an intercepted fixture; the standalone demo opens the generated file. Installation tests use temporary mock host filesystems. No package installation, hardware changes, live guest actions, authenticated live requests or deployments are part of these tests.

The manager's PVE 9.x gate is not proof of compatibility with every native UI build. Guest power operations additionally require adequate UID, registration time, configuration and observed state evidence. Some guest controls may be unavailable. No live-cluster certification is implied. Native console and power operations require appropriately scoped accounts, normal PVE access and separate real-host evaluation.

The standalone bilingual demo has no authenticated PVE wrapper, request client, remote control or console session. Orbit ships no private host collector or hardware tuning tools. MIT and third-party icon notices are included.
