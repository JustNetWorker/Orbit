# Optional live smoke test: disposable Proxmox only

**Not a test result.** The automated fixtures do not certify a PVE version. This
procedure covers inventory with real PVE responses. It does not validate any
write, migration, backup/restore or host operation.

## Prepare an independent lab

Use an already authorized, disposable x86-64 machine (or a hypervisor that
explicitly supports nested KVM). Do not use a production host, a home cluster,
a public demo, a paid trial or a shared disk. If no such platform is available,
leave this gate **not run**. Run Fleet in a separate trusted single-user Linux
environment. The PVE interface should be reachable only on the private lab
network. Do not bridge to production; no public listeners.

Have the lab administrator prepare one PVE node and two inert synthetic guests
with distinct VMIDs on that lab only. No OS image or guest workload is required
for the inventory check; do not boot the guests. Record the PVE version, expected
guest types/IDs, and the UTC start time. Use no personal names or real data.
Use a dedicated expiring privilege-separated token, limited to VM.Audit on
one test guest only. Apply limited permissions to both its owner and token.
Configure Fleet using the [read-only setup](README.md#read-only-connection);
verify TLS, pin the private endpoint IP, do not add a management section,
and leave write tokens absent. Never include a token or private key in evidence.

## Observe; do not operate the cluster through Fleet

1. Poll the real site. Compare the Fleet guest list to native PVE API data
   viewed with the **same token**, not an administrator account. The permitted
   guest should be visible; the deliberately out-of-scope guest must not be.
   Do not infer the host has zero guests or zero load from missing metrics.
2. On the Fleet client only, disconnect its **lab-only** network adapter.
   After an unsuccessful poll, expect the last accepted site to be stale and
   excluded from current totals. After at least five minutes since the last
   successful observation, expect its cached guest/node rows to disappear.
   No guest, package, token, node or cluster-network action is required.
3. Reconnect that adapter. After a successful poll, expect fresh rows to
   match native token-visible rows again, with a new observation time.
   Stop and record a mismatch instead of enlarging privileges.
4. Save only the version, UTC timings, redacted expected/observed counts,
   and per-check pass/fail. Stop Fleet, revoke the temporary token via the
   authorized lab administrator and retire the disposable environment. Do
   not test duplicate VMIDs by trying to create them in PVE: malformed
   inventory, concurrent response ordering and write paths stay synthetic.

References: [Proxmox VE administration guide](https://pve.proxmox.com/pve-docs/pve-admin-guide.html),
[API viewer](https://pve.proxmox.com/pve-docs/api-viewer/).
