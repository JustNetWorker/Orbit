# Orbit Web (Native) 6.10.0 candidate · release notes (unpublished)

- Added separate mobile read-only view, using actual authorized same-origin API observations without credentials handling, native mutations, or dependency on stock desktop ExtJS. Explicit fallback and honest freshness/ACL display; real device validation pending.

> **Release gate.** Native 6.9.3 is the intended predecessor candidate, not a confirmed published release. Do not publish or install 6.10.0 as a release until 6.9.3 is actually released with precisely the pinned predecessor bytes and this candidate passes final review and browser CI. If the published predecessor differs, stop and re-review the migration pin, test fixture and documentation. No live PVE certification is implied.

## What changed

- The local maintenance worksheet compares up to three visible guests without new API calls or persistence. It displays reported capacities, status and tags, not readiness or backup evidence. Unverified registration identities are explicitly short-lived snapshots.
- Future-dated resource samples after a local clock rollback are rejected as stale.

- On the Native guest overview, combine exact node and tag filters with type, status and text. Counts cover only the guests visible to the current account, not the whole cluster. Filters do not add API requests or persist guest identifiers.
- Missing or malformed resource readings are not interpreted as zero. Incomplete samples are not presented as complete totals. Permission errors and slow responses have dedicated fixture coverage.
- This is the **Native Web** candidate. It does not install, upgrade, migrate or bundle **Fleet**. The synthetic standalone and hosted demos are not the authenticated native panel or a substitute for live PVE testing.

## Supported migration

The only accepted predecessor is the byte-exact intended **6.9.3 candidate** `dist/orbit.html` in commit `150e3c659fe9c4a4e637dfee78b090bd0d124756`. Its SHA-256 is `2b90379213cd2ff47cfc2878a7985ab05dd470e72f8e90711855c8fc39af4d2c`. That is **not** the 6.10.0 hash passed to `--sha256`; obtain the new hash independently for the exact bundle you intend to use. The manager’s “Verified Orbit 6.9.3” message establishes an exact local byte match only, not public availability or provenance of a downloaded bundle.

On an absent page, use `install`; on exact verified 6.9.3, use `backup` under a unique ID, then `update` with that ID. A rollback from verified 6.10.0 restores that same 6.9.3 backup byte for byte and retains the backup. The manager refuses older (including 6.9.1), customized or otherwise unrecognized installations with the trusted candidate hash. Do not delete, rename or loosen permissions on an existing page to force an update.

The offline release gate (`tests/test_exact_migration.py`) exercises the **packaged manager**, both actual HTML files, a mock PVE filesystem, backup permissions, edited-page and missing/unsafe-backup refusal, and rollback without the distribution files. The test-only compressed predecessor is never shipped in the runtime archive. Maintainers with the candidate Git object can check its provenance independently, without a network or a host:

```sh
git show 150e3c659fe9c4a4e637dfee78b090bd0d124756:dist/orbit.html | sha256sum
xz -dc tests/fixtures/orbit-web-6.9.3.html.xz | sha256sum
```

Both outputs must match the pinned **old** digest above. Before publication, independently verify the actual released 6.9.3 orbit.html against that digest; a matching candidate source object alone does not establish that the release exists. Use the trusted external release checksum list for the **new** ZIP and page. Withhold installation if trustworthy checksums for both are unavailable.

## Release contents and verification

The prepared installation archive is `Orbit-Web-6.10.0.zip`; it is not GitHub's automatic source ZIP. The release builder produces it alongside `orbit.html`, `orbit-demo.html` and the external `SHA256SUMS` in `release/`. Verify the ZIP against an independently trusted checksum before extracting or running included code. Verify standalone downloads against that same trusted list. For release preparation, use a clean checkout/output directory and stage only those four named files; never publish an entire working directory. The manager validates the HTML against a supplied digest and checks local manifest/file consistency; it does not authenticate its own Python script or independently sign the demo.

The installation ZIP contains only allowlisted files: built HTML, manifest and checksums, the offline manager, documentation and notices. No development sources or tests are required on the host. See the [English quick start](../README.md#quick-start-install-on-a-test-node) or [Russian guide](../README.ru.md).

## Scope

Build outputs, screenshots and browser interactions use synthetic data only. Browser tests use an intercepted fixture; the standalone demo opens the generated file. Installation tests use temporary mock host filesystems. No package installation, hardware changes, live guest actions, authenticated live requests or deployments are part of these tests.

The manager's PVE 9.x gate is not proof of compatibility with every native UI build. Guest power operations additionally require adequate UID, registration time, configuration and observed state evidence. Some guest controls may be unavailable. No live-cluster certification is implied. Native console and power operations require appropriately scoped accounts, normal PVE access and separate real-host evaluation.

The standalone bilingual demo has no authenticated PVE wrapper, request client, remote control or console session. Orbit ships no private host collector or hardware tuning tools. MIT and third-party icon notices are included.
