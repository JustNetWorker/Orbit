# Orbit Web (Native) 6.11.0 candidate · release notes (unpublished)

> **Release gate.** Complete review, synthetic browser and packaging checks, then validate the native handoff on an approved disposable guest before deployment. The public candidate branch provides no installable release.

## Mobile node status

Overview and Tasks keep the selected node name and status together on narrow screens. Missing readings and an empty inventory have separate guidance. The selector uses the current inventory and makes no additional request. Its name, status and hints disappear with the snapshot. Expiry moves keyboard focus to Refresh when the focused action is removed. A changed guest state, template flag or node status during a review invalidates the previous cards.

## Mobile guest checks

The installed mobile page makes only authorized same-origin GET requests. It checks the selected registration against inventory, current configuration, pending changes, current status and exact guest permissions before showing intents and again on confirmation. The destination is the [PVE 9 mobile guest page](https://git.proxmox.com/?p=ui/pve-yew-mobile-gui.git;a=blob;f=src/main.rs;hb=0889b25b46b2a9a5d883f7550dfb9748767a58f0#l54). Its fragment contains only the guest type, node and VMID. Review the target and account there before selecting a command. Older installations and guests missing registration metadata retain ordinary reads and the general Proxmox link.

### Guest identity matrix

[Guest identity in Proxmox VE](https://github.com/proxmox/pve-docs/blob/master/vzdump.adoc#guest-identity) starts with 9.3. Existing guests acquire `uid` and `rtime` on the first configuration write by a 9.3+ node. The version alone does not qualify a guest. Orbit checks the evidence on each read and never requests a configuration change.

| Synthetic QEMU and LXC fixtures | Expected result at the installed mobile URL |
| --- | --- |
| PVE 9.2.x or any guest missing either `uid` or `rtime` | Read-only visible inventory and the native root link `/`. No inferred guest target or speculative permission request. |
| PVE 9.3+ with matching `uid` and `rtime`, complete state and exact ACL grants | Two successful checks open `/?mobile=1#/resources/<type>/<node>/<vmid>` for the selected guest. |

Both rows require zero mobile Orbit power POSTs. A successful fixture redirect verifies only the destination URL. Keep live PVE validation and physical iPhone Safari, Home Screen and VoiceOver checks separate.

### Native execution and task evidence

The standalone page has no trusted login generation or native CSRF context. The [QEMU](https://git.proxmox.com/?p=qemu-server.git;a=blob;f=src/PVE/API2/Qemu.pm;hb=f3896e47bef4c01587ecd38656f1ef22d4d40e3e#l3752) and [LXC](https://git.proxmox.com/?p=pve-container.git;a=blob;f=src/PVE/API2/LXC/Status.pm;hb=045dd6d6a753f58cd5467d2be84f5d72325fdb78#l126) power methods accept no expected registration. A replacement could reuse the VMID after the last read. For these reasons mobile Orbit has no power request path. All authentication, CSRF, final authorization and execution stay in Proxmox. [Native LXC reboot](https://git.proxmox.com/?p=pve-container.git;a=blob;f=src/PVE/LXC.pm;hb=045dd6d6a753f58cd5467d2be84f5d72325fdb78#l3420) can force a stop on timeout.

Task comparison is a separate read on user request. It uses a visible, complete non-token archive entry, the [task status endpoint](https://git.proxmox.com/?p=pve-manager.git;a=blob;f=PVE/API2/Tasks.pm;hb=ca3bcb0f76d464d365294baa4e571388a6f21912#l454) and a new guest observation. The API path necessarily includes the encoded UPID and its owner. Orbit excludes these from display, saved preferences and the handoff. A task exit of OK and matching observed state cannot establish causality, reboot or session continuity. Verify ambiguous results in PVE before taking any further action.

Mobile checks enforce a 9-second request budget and a 16-second snapshot lifetime from the start of the inventory request. A backwards clock reading invalidates the observation. Closing a dialog cannot restore an expired list. A current lock or template reported only in the pending view still blocks the handoff.

Elapsed time on a task card comes from the archive timestamps. Only explicit `ERROR` and `TASK ERROR` markers identify errors. Other unrecognized text stays unclassified and private. A supplied terminal completion time must agree with the archive. For a start or reboot, the estimated boot time must fit the task window at both ends of the status request. Ambiguous results require a native check.

The iPhone instructions on Overview prepare a clean `?view=mobile` shortcut. Real iOS Home Screen behavior, VoiceOver and live PVE are outstanding checks. The Web package does not update Fleet or change the desktop controls.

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
