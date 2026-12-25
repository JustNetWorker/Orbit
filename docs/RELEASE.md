# Orbit Web 6.9.1 Public Beta · release notes

## 6.9.1 beta maintenance

- CPU, memory, disk and network use consistent chart identities. Theme Studio preserves saved v1 hex values: graph slots 1–6 correspond to CPU, memory, disk, network, GPU and other. Mobile controls have larger touch targets, and the closed resource planner takes less vertical space. The native wrapper and offline demo use the same Orbit mark.
- A read-only GitHub Actions workflow checks reproducible artifacts, Python/Node tests and both synthetic Chromium suites on pushes and pull requests.
- Simplified bilingual onboarding, with an offline demo, a verified prebuilt installation bundle, a clear fresh-install/upgrade decision, and rollback/removal instructions.
- The manager recognizes the exact public 6.9 page as the supported predecessor. A uniquely named verified backup is required for update. Unknown or modified installations are refused. For 6.8, complete the verified 6.9 migration first.

## Release contents and verification

The prepared installation archive is `Orbit-Web-6.9.1.zip`; it is not GitHub's automatic source ZIP. The release builder produces it alongside `orbit.html`, `orbit-demo.html` and the external `SHA256SUMS` in `release/`. Verify the ZIP against an independently trusted checksum before extracting or running included code. Verify standalone downloads against that same trusted list. The manager validates the HTML against a supplied digest and checks local manifest/file consistency; it does not authenticate its own Python script or independently sign the demo.

The installation ZIP contains only allowlisted files: built HTML, manifest and checksums, the offline manager, documentation and notices. No development sources or tests are required on the host. See the [English quick start](../README.md#quick-start-install-on-a-test-node) or [Russian guide](../README.ru.md).

## Scope

Build outputs, screenshots and browser interactions use synthetic data only. Browser tests use an intercepted fixture; the standalone demo opens the generated file. Installation tests use temporary mock host filesystems. No package installation, hardware changes, live guest actions, authenticated live requests or deployments are part of these tests.

The manager's PVE 9.x gate is not proof of compatibility with every native UI build. Guest power operations additionally require adequate UID, registration time, configuration and observed state evidence. Some guest controls may be unavailable. No live-cluster certification is implied. Native console and power operations require appropriately scoped accounts, normal PVE access and separate real-host evaluation.

The standalone bilingual demo has no authenticated PVE wrapper, request client, remote control or console session. Orbit ships no private host collector or hardware tuning tools. MIT and third-party icon notices are included.
