# Orbit Fleet · 7.2.0-beta

Fleet is a local multi-site dashboard independent of Orbit Web. Installing Fleet does not modify Proxmox or its native panel. Use one entry per distinct Proxmox cluster or standalone host.

## 7.2.0-beta candidate (in development)

- Local VM resource what-if for a visible node, with independent measurement expiry.
- A refresh has one 20-second window for session, inventory, permissions and recent jobs together. A timeout clears stale controls and lets you retry. It never retries a submitted action.
- Each submitted action and each status check has a 20-second response window. A timeout leaves the outcome unknown. It does not cancel the operation. Use **Check task** in the journal to update the open result without submitting the action again.
- Fleet closes a maintenance checklist when the selected node's visible guests or their states change. A clone plan also requires continued access to its destination node, storage and VMID.
- If a refresh reveals lost access, Fleet revokes the affected selection immediately, even while the job list is loading. A plan must match the requested target and parameters. A missing or mismatched job receipt gives **Unknown outcome**. Check the journal and Proxmox before retrying.
- If a refresh loses the selected site, online node, free VMID, storage or CT template, Fleet drops the unsubmitted VM/CT creation plan. Review a new plan before confirming. Submitted jobs keep their status view.
- Fleet shows only the latest manual Proxmox checklist. Changing the site or guest, or losing current inventory for the target, clears the checklist and discards late replies.
- Offline `--check-config` checks local startup files without connecting to PVE, starting a collector or writing an audit journal.

This is a candidate, not an announcement of a published release. Until released, use a verified edition from GitHub Releases.

## Changes in the preceding 7.1.0-beta candidate

- Improved guest search, combined filters (site, type and status), numeric VMID or name sorting, a visible-match count and clear-filter control. The filters do not change totals or grant new actions; stale, empty and unavailable inventory are shown separately.
- **Compare sites** shows a compact per-site view from the current snapshot, including online/visible nodes, running/visible non-template guests, templates and unclassified rows. Guest filters do not affect it. Stale counts are explicitly last known, and unavailable or loading counts are never shown as zero.
- **Saved guest view** remembers one search, site, type, status and sort order in tab memory only. Replace, apply or forget it without another collector request. Reloading or logging out forgets it; removing a bookmarked site also discards its view rather than applying it to every site.
- Fixed late inspection results/errors replacing a newer selection.
- Fixed stale or removed selections retaining outdated inspection details.
- Reject conflicting QEMU/LXC VMIDs within one site instead of treating invalid inventory as fresh. Read-only details and native handoff also reject ambiguous or non-integer guest IDs.
- Inconclusive task results (including blank and warning-only exit status) retain their reconciliation lock rather than permitting an inferred failure to release it.
- Fixed VM/CT creation name validation for the HTML Unicode Sets regular-expression syntax.
- Distinguish read-only network/storage inspection labels from manual native change operations.
- Stage complete release files before replacing the previous artifacts, so a failed staging write does not truncate an existing release.
- Publish inventory and controls as one coherent view; on failed refresh, mark data unavailable, revoke unsubmitted confirmations and preserve submitted-task readback. Logout immediately conceals private inventory and invalidates earlier asynchronous responses; an uncertain logout conceals the current tab until an intentional login. Reloading may reconnect using a still-valid server cookie if logout was not confirmed.
- Local aggregate JSON report with explicit preview and copying; no host or guest identifiers, credentials or raw errors. Storage backup content flags are not treated as proof of archives or restores.
- Ignore common local Fleet credentials and runtime database files as an extra safeguard; keep actual runtime files outside the checkout.

The repository also prepares an opt-in GitHub Pages preview of the fictional **Orbit Web** demo, not a hosted Fleet service. Publication is a separate manual workflow. The installed Orbit Web 6.9.1 page and its offline download are unchanged.

This is still a beta: fixes are covered by isolated automated fixtures, not a live PVE installation. Existing permissions and management limits remain in place.

## VM capacity what-if

Open **VM capacity what-if** in the Fleet dashboard, choose a visible, fresh site and an online node, then enter the proposed VM RAM, vCPU count and your own RAM reserve. The arithmetic is local: reported maximum RAM minus its reported usage, rounded down to whole MiB, minus the requested RAM and reserve. Negative remainder means an arithmetic shortfall. Observed CPU utilization is shown separately from the requested vCPU count versus logical CPUs; it is not a forecast of CPU demand. Unknown, incomplete, stale or inconsistent node measurements block the calculation. Live estimates also expire in the browser: at most 65 seconds minus the larger of the collector’s bounded monotonic observation age and its wall-time observation age, elapsed snapshot request time and a one-second timestamp safety margin. Both collector ages must be valid; a backwards wall-clock change cannot extend the monotonic freshness budget. An unanswered refresh cannot keep an old estimate current; the fixed fictional demo timestamps are exempt only in demo mode.

This is not a placement approval, actual allocatable memory estimate or overcommit model. Fleet does not assess hidden workloads, indirect memory use/caching, hypervisor overhead, storage, future demand or permission to create a VM. Check native Proxmox before placing any workload. Inputs remain in the current page only, reset on auth loss/logout or a removed target, and are not included in the exported summary. No additional collector requests or management actions are made.

## Start with the fictional demo

Requirements: Linux, Python 3.11+; for real polling, a maintained system curl 8+. The demo uses fictional resources and no PVE credentials or network requests to PVE.

From the repository root, run `cd fleet && python3 -m orbitfleet --demo`.

For a packaged release, obtain the archive and the independently trusted published checksum. A checksum from the same untrusted download source is not proof of authenticity. In a private download directory:

```sh
grep -E '^[0-9a-f]{64}  Orbit-Fleet-7\.2\.0-beta\.zip$' SHA256SUMS | sha256sum -c
# Only proceed if the correct archive is verified.
unzip Orbit-Fleet-7.2.0-beta.zip
python3 -I orbit-fleet.pyz --demo
```

Open http://127.0.0.1:8766/. Ctrl+C stops the process.

In **VM capacity what-if**, select **Demo Alpha** and **alpha-n1**. Enter 2048 MiB RAM, 2 vCPUs and a 1024 MiB reserve. You should see 5120 MiB remaining. Switch to **Demo Beta** and **beta-n2** to see how Fleet handles missing measurements.

## Read-only connection

Use a dedicated local OS account or a trusted single-user workstation. **Local loopback is not user authentication** in read-only mode: other programs/users able to access that local port can see inventory. Never publish this HTTP port or put it behind a shared reverse proxy.

1. In native PVE, create a dedicated service identity on each site and enable privilege separation for its API token, with expiry. On both user and token, grant only the needed audit privileges (`Sys.Audit` for selected nodes, `VM.Audit` for selected guests). For storage inventory use `Datastore.Audit` on selected storage only where required. PVE filters objects/fields by permission; success is not proof of full visibility. Never give Fleet a root or Administrator token.
2. Copy the example and edit it locally:

Do not edit the checked-in example in place. Keep runtime configuration, token files, private TLS keys, password verifier and audit state outside all source checkouts in the private directories below. The repository ignore list is only a safety net for common filenames; it does not protect tracked files or arbitrary custom filenames.

```sh
umask 077
mkdir -p "$HOME/.config/orbit-fleet"
chmod 700 "$HOME/.config/orbit-fleet"
cp examples/config.json "$HOME/.config/orbit-fleet/config.json"
chmod 600 "$HOME/.config/orbit-fleet/config.json"
```

3. Set each HTTPS endpoint certificate name, explicit pinned private IP and unique file names. Names do not cause DNS lookups; the pinned address is used and the HTTPS certificate must validate for the endpoint name. Use correct IP SAN if the endpoint is an IP literal. If the private Proxmox CA is needed, obtain and authenticate the **public CA certificate** independently, store it as a regular file in the private directory (0600 recommended). Remove ca_file only if system trust covers the endpoint. Never disable TLS verification. The supplied .example names and addresses are fictional.
4. Save the private PVE token value directly in each named file through your own trusted local editor, owned by your OS user, mode 0600. It is one line in the form `user@realm!tokenid=UUID` with no PVEAPIToken prefix. Never paste secrets into chat, browser inputs, terminal arguments, logs or a repository.
5. Start from the extracted archive directory:

```sh
python3 -I orbit-fleet.pyz --config "$HOME/.config/orbit-fleet/config.json"
```

To check the existing local configuration files before starting Fleet, add `--check-config`:

```sh
python3 -I orbit-fleet.pyz --config "$HOME/.config/orbit-fleet/config.json" --check-config
```

Exit status 0 means the startup loader accepted the local config, file ownership/permissions and read-token files; exit status 2 means validation failed. In read-only mode the check does not read management-token files. The check prints a fixed message rather than the contents or addresses from your config. It does not start the collector or HTTP listener, prompt for a password, or contact PVE. Omit `--port` in check mode; there is no listener. This is not a PVE connectivity, credential, TLS trust or ACL test.

The snapshot distinguishes connected, stale, unavailable, denied and partially visible sites. Missing measurements are unknown, not zero. Totals describe configured visible fresh nodes, not a synchronized measurement or proof of distinct physical hardware. Never add duplicate destinations for the same cluster.

## Optional authenticated management beta

This mode requires local explicit opt-in, a dedicated state directory, trusted TLS certificate for the Fleet UI (including IP SAN 127.0.0.1), and an app password set privately on the collector machine. Use your existing trusted internal CA or independently install/verify a local CA; do not click through certificate warnings. The Fleet UI TLS key is distinct from the PVE public CA file.

```sh
umask 077
mkdir -p "$HOME/.local/state/orbit-fleet"
chmod 700 "$HOME/.local/state/orbit-fleet"
python3 -I orbit-fleet.pyz --init-password --state-dir "$HOME/.local/state/orbit-fleet"
python3 -I orbit-fleet.pyz --managed \
  --config "$HOME/.config/orbit-fleet/config.json" \
  --state-dir "$HOME/.local/state/orbit-fleet" \
  --tls-cert "$HOME/.config/orbit-fleet/ui-cert.pem" \
  --tls-key "$HOME/.config/orbit-fleet/ui-key.pem"
```

After initializing the password and preparing the UI certificate/key, the managed command can also be checked without starting Fleet:

```sh
python3 -I orbit-fleet.pyz --check-config --managed \
  --config "$HOME/.config/orbit-fleet/config.json" \
  --state-dir "$HOME/.local/state/orbit-fleet" \
  --tls-cert "$HOME/.config/orbit-fleet/ui-cert.pem" \
  --tls-key "$HOME/.config/orbit-fleet/ui-key.pem"
```

This mode also checks the configured management-token files, reads the existing local owner verifier without changing it and loads the UI certificate/key using the same protected TLS loader as startup. Temporary private TLS snapshots are removed after the check; no persistent state is written. It does not create or inspect the audit database, initialize the owner, or verify browser trust, certificate name/expiry, actual PVE permissions or port availability. Passing is a local-file readiness check, not authorization for a management action.

Open https://127.0.0.1:8767/, verify trust, authenticate. A private authenticated SSH tunnel may carry the loopback port if the client and server use the same port; the browser must still authenticate the UI and verify its TLS identity. Never expose the listener publicly.

Configure management only where needed. A site may include the following optional object (illustrative, not a usable enrollment):

```json
{
  "exclusive": true,
  "tokens": { "power": "power.token" },
  "guests": [],
  "nodes": [],
  "storages": [],
  "bridges": [],
  "templates": [],
  "new_vmids": []
}
```

This is the value of the site's management field. Enroll a guest only after checking its actual type, VMID, UID and registration time (rtime) in the native API and your own inventory. Use a distinct privilege-separated token, limited to VM.PowerMgmt and the necessary VM.Audit on that exact guest path. An entry has fields type, vmid, uid and rtime. No enrollment means no write authority. Different roles and token files are necessary for other implemented capabilities; do not grant them simply to make a disabled control available. Configuration changes require restarting Fleet. Do not edit or recreate an enrolled resource in another UI while its operation is pending; PVE lifecycle endpoints lack an atomic incarnation guard.

### Implemented capability table (beta; native contracts and isolated fixtures, not a live PVE certification)

| Direct capability | Preconditions and dedicated credentials |
| --- | --- |
| Inventory and maintenance plan | Audit-only token per site. Node health, network, storage, services and available updates can be inspected in managed mode. Selected-node maintenance checklist shows token-visible active and unknown guests, but never authorizes or performs reboot. |
| Guest start / graceful shutdown / reboot | Exact enrolled UID+registration time, VM.Audit + VM.PowerMgmt at the guest; no HA or pending configuration. |
| Create disk snapshot | Stopped enrolled guest, unique name, native feature check, no RAM capture; management token file key `backup` needs only VM.Snapshot + VM.Audit at that guest for this function. Do **not** grant VM.Backup unless another separately reviewed feature requires it. |
| View core count/RAM; reduce CPU/RAM | Read-only view for visible guest; stopped enrolled guest, native digest, `allocate` token with VM.Config.CPU and VM.Config.Memory + VM.Audit on that guest. Reducing resources can affect applications after reboot. |
| Create blank QEMU VM | Explicit reserved VMID in new_vmids, allowlisted online node and existing thick nonshared LVM storage, capacity and global VMID collision check; single empty disk, no NIC/OS/auto-start. `allocate` token needs exact new VMID's VM.Allocate and appropriate VM.Config.*, plus Datastore.AllocateSpace and read rights on selected storage and node. VM.Allocate is broad within its path; restrict to the exact reserved ID. |
| Create unprivileged LXC | Exact independently verified Debian/Ubuntu amd64 traditional OS template in `management.templates`, its source dir in storages, reserved free VMID, approved node and thick nonshared LVM rootdir; exact template volume, size and ctime checked before dispatch. No credentials, NIC, extra mounts/features, startup or HA. The native API exposes no trusted archive digest; operator verifies the archive independently and guarantees it is unchanged through reconciliation. Use `allocate` limited to new VMID's VM.Allocate and required VM.Config.*, exact target/storage allocation and required template access/audit. Configure login/network manually later. |
| Stage disconnected QEMU NIC | Stopped enrolled no-NIC plain QEMU; approved existing active portless manual bridge, no new bridge or host configuration. Dedicated `network` token: VM.Config.Network + VM.Audit on exact guest and SDN.Use on known bridge plus required node audit. Native digest PUT fixed net0=VirtIO, link_down=1, firewall=1; check persisted disconnected link and native generated valid MAC. No IP, MAC supplied by browser, VLAN, host firewall rule modification, actual connectivity or global uniqueness claim. Enable connectivity manually later in native PVE. |
| Full QEMU clone (same node) | Only simple stopped enrolled guest, no NICs/host resources/snapshots, exact free reserved destination ID, verified owned volume sizes and thick local nonshared LVM destination. `allocate` token needs VM.Clone at the source, VM.Allocate at the exact destination, necessary storage rights and audit visibility. A native task must be reconciled with the new guest. |
| Full LXC clone (same node) | Plain stopped enrolled unprivileged Debian/Ubuntu amd64 CT only; solely one rootfs, no network/device/mount/features/custom hooks/snapshots/pending. Source and target thick nonshared LVM rootdir; exact source and destination volume sizes, unique reserved ID, verified archived native task and new incarnation, no auto-enroll/start. `allocate` limited to VM.Clone source, VM.Allocate exact destination and necessary storage/audit scopes. Native clone copies guest filesystem data, stored passwords/keys and per-guest firewall metadata; it stays disconnected. |
| Cold QEMU migration (same cluster) | Only stopped enrolled QEMU, explicitly secure datacenter policy, confirmed quorum, positive native preflight, shared storage on both nodes, verified matching owned volumes, no NICs/local resources/hooks/snapshots/replication. Separate `migrate` token requires VM.Migrate + VM.Audit for the exact guest, strictly necessary storage and node/cluster audit. No cross-cluster migration or implicit fallback. |

Direct actions are deliberately narrow. Backup and restore, snapshot rollback/deletion, other CT creation/clone, CT migration, other guest config, host network and storage changes, package-index refresh, actual package upgrades and service control, reboot/shutdown of the Proxmox node, console, and VM/CT deletion are **manual native operations only**. Fleet displays a read-only checklist rather than executing them. Native backup can inherit host defaults including hooks the restricted token cannot reliably disable. Node reboot cannot prove every guest is stopped with ACL-filtered inventories or acquire a native admission lock to exclude new guest activity. Service APIs do not expose unit overrides/dependencies or an atomic unit identity; package index refresh inherits local apt configuration/hooks. Host network pending-config revert is not a guaranteed rollback of already applied changes; storage configuration rights are broad and affected workload visibility can be partial. Fleet therefore leaves those operations as explicit manual steps. No unsafe permission escalation is a solution. No claimed direct full parity with the native PVE panel.

Keep exclusive access to the named resource during a plan, execution and reconciliation (no concurrent deletion/recreation, migrations or changes from other clients). The native API does not provide an atomic incarnation guard for all operations. Unknown cases remain locked; if task history lacks evidence, use native PVE to reconcile and do not clear or delete the journal to evade that lock. Fleet currently has no automatic unknown-claim clearing or online password rotation.

### Scope and limits

- Only actions explicitly marked available and enabled by the operator are executable. A plan or native handoff is not an executed operation. Unsupported permissions, missing identities on older PVE releases, failed prerequisites and incompatible API schemas disable direct actions.
- For direct actions, review the exact target/site, effect and pending configuration. Confirm the displayed phrase and wait for accepted/running/completed/unknown state. Accepted does not mean success.
- A lost response is ambiguous. Fleet must not automatically retry changes; reconcile the exact task and target in the native panel before further actions. Graceful shutdown cannot guarantee guest applications saved. Never use a force-stop workaround.
- Deletion, root shell, unsafe host network/storage changes, actual system package upgrades and features without verified safe API support remain in native Proxmox. A backup completion isn't proof a restore will work. Do not use this beta as your only recovery method.
- Current compatibility is limited to tested capability contracts, not certification for every PVE 9.x release. Test first on an isolated disposable environment. No live PVE tests are part of the development fixtures.

## Remove

Stop with Ctrl+C, revoke dedicated API tokens through native PVE, and remove private configuration and state only when unresolved operations are reconciled and audit records are no longer needed. No Proxmox patch or package uninstall is necessary.
