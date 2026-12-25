# Orbit Web 6.9 Public Beta · release notes

## New in 6.9

- Live English/Russian Orbit localization with a local preference; view position, sorting, filters and chart range are retained when supported. Active confirmation dialogs and pending power operations block switching. A selected Memory Planner calculation requires a localized warning; declining preserves the selection and accepting clears the local calculation. Native Proxmox UI and server-provided names remain unmodified.
- A separate, standalone and bilingual interactive **DEMO**. All node, guest, PCI and chart records are synthetic. It has no authenticated PVE wrapper, request client, remote control or console session. Its built document has a hash-tied inline script and a restrictive Content Security Policy.
- Offline manager with package-family check, independently supplied HTML SHA256, local manifest/file validation, explicitly named verified 6.8 backup, staged 6.9 installation/update, rollback and uninstall. Fresh install and backup now use native atomic no-replace rename (no hard-link crash window); unsupported filesystems fail closed. Does not update Proxmox itself and does not change stock files or services.
- Mobile navigation improvements; Theme Studio and Driver Center are localized. Hardware data still depends on the native PVE API and guest management still depends on native account permissions.

## Verification scope

Build outputs, screenshots and browser interactions use synthetic data only. Browser tests block all traffic outside the local intercepted fixture; the standalone demo test opens the generated file. Installation tests use temporary mock host filesystems. No package installation, hardware changes, live guest actions, authenticated live requests or deployments were performed.

The PVE 9.x gate is not proof of compatibility with every native UI build. Guest power operations additionally require adequate UID, registration time, configuration and observed state evidence, so some guests may have these controls unavailable. No live-cluster certification is implied. Native console and power operations require appropriately scoped accounts, normal PVE access and separate real-host evaluation.

The installation package includes only allowlisted files; both built HTML downloads are also provided separately. The external SHA256SUMS covers the ZIP and both HTML assets. Verify a downloaded ZIP against its independently trusted hash before extracting and running the included code. Manager checksum validation authenticates the HTML against a supplied digest; it does not authenticate its own Python script or independently sign the demo. Avoid concurrent manual edits and package upgrades. MIT and third-party icon notices are included.
