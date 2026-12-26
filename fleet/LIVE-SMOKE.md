# Limited live read-only smoke — 7.1.0-beta

Observed on 26 December 2026 UTC, against a disposable single-node PVE 9.2.2 installation with a pre-test snapshot. The client was macOS with Python 3.14.7 and system curl 8.7.1; this is a smoke-test observation, not an expansion of the documented Linux support requirement. The tested release candidate's SHA-256 for `orbit-fleet.pyz` was `8280aeed71766a9eec3ce74f325f0a4df6ae3f18834e9c4c01bf54d513225833`.

| Check | Observation |
| --- | --- |
| TLS with private PVE CA and pinned private endpoint | Passed; certificate verification succeeded |
| Dedicated privilege-separated, expiring audit token | Passed; effective permissions were audit-only, limited to selected node, storage and guest paths |
| Native PVE inventory vs Fleet | Passed; two inert stopped diskless/networkless QEMU fixtures existed, one was visible to the token and exactly that guest appeared in Fleet; the other did not |
| Read-only Fleet local API | Passed; read mode, no available write operations, no CSRF for read mode; missing request marker and a read-mode plan request were rejected with HTTP 403 |
| Revocation | Passed; after the temporary token was revoked, the next normal collector poll marked the site unavailable with authentication failure and removed its node/guest rows; write operations remained unavailable |
| Cleanup | Passed; temporary identity, ACLs and token removed, local token/config deleted, both synthetic stopped guests removed; original empty inventory restored |

This test was deliberately narrower than [the isolated lab procedure](READONLY-LAB.md): the management network was not completely isolated, so no network interruption, load, exploit attempt, guest boot, write-mode operation through Fleet, migration, backup/restore, or host action was tested. The browser UI remains covered by automated fixtures and separate CI browser checks, not a live-browser demonstration of this smoke. Read-only storage API visibility was checked separately, not storage UI. No production host was a test target; identifying values, credentials, topology and raw logs are omitted.

## Linux managed-mode authorization and read-only smoke — original artifact

The same original release candidate was subsequently exercised locally on the disposable Linux PVE 9.2.2 node. The temporary setup used audit-only access and no enrolled guest-write scope. The collector's managed-mode listener was used to check local authentication and read-only operations, not successful mutations.

| Check | Observation on the original release candidate |
| --- | --- |
| Local authentication | Unauthenticated inventory returned HTTP 401; HTTPS login succeeded and returned a secure session cookie |
| Capability and inventory view | Fresh inventory contained one stopped QEMU; guest write capabilities were empty with the audit-only setup |
| Request authorization | Missing CSRF and wrong-origin requests returned HTTP 403 |
| Guest configuration | **Failed readback check:** HTTP response showed two CPU cores but omitted memory, although PVE reports this QEMU setting as scalar JSON text (e.g. `"1024"`) |
| Selected node health / storage / network | Read-only requests returned HTTP 200 with 1 / 2 / 1 visible rows respectively |
| Unenrolled guest configuration plan | HTTP 409 `not_enrolled`; recent action journal remained empty and native device configuration was unchanged |
| Logout and cleanup | Logout invalidated the old cookie; temporary identity, ACLs and local state were removed |

A separate observation of native PVE 9.2.2 responses confirmed that the cluster resource rows and current guest status lacked the required guest UID/runtime identity evidence; the configuration metadata contained creation fields but no UID/runtime identity pair. The initial resource status after creating an inert fixture was unknown. No identifiers were synthesized or inferred. These observations mean this installation does **not** establish the prerequisites for Fleet's guarded direct-management workflow. Use native Proxmox for management; do not assume create, clone, power or other write operations can be verified on this version.

## Linux read-only retest — corrected artifact

The source correction normalizes a canonical positive decimal QEMU memory scalar **only in the read-only configuration view**. It labels incomplete identity evidence and explains identity-related plan rejection without exposing identity values. The guarded write path and identity requirements are unchanged.

The exact corrected release candidate was subsequently retested locally on the disposable Linux PVE 9.2.2 node:

- ZIP SHA-256: `9da60ce8a3e08fafbed53e1ca39f226179f799fe07aef5facd347d8dbf27708a`
- Embedded `orbit-fleet.pyz` SHA-256: `286503daddd59f544b108a3cf7b6d2116a761cad77cf36100907da1a88937ecf`

| Check | Observation on the corrected artifact |
| --- | --- |
| Guest configuration — red to green | **Passed:** readback returned two CPU cores, 1024 MiB memory, and the `identityEvidence` field. The latter is not proof of eligible direct management |
| Local authentication | Unauthenticated inventory returned HTTP 401; HTTPS login returned a secure session cookie |
| Capability and inventory view | Fresh inventory contained one scoped stopped QEMU; guest write capabilities remained empty |
| Request authorization | Missing CSRF and wrong-origin requests remained denied |
| Selected node health / storage / network | Read-only requests returned HTTP 200 with 1 / 2 / 1 visible rows respectively |
| Unenrolled guest configuration plan | HTTP 409; recent action journal remained empty and native device configuration was unchanged |
| Logout and cleanup | Logout invalidated the old cookie; temporary test identity, ACLs and local state were removed |

This retest closes the specific read-only memory readback failure. The previously observed missing guest identity fields on this PVE installation remain a limitation: neither guest write enrollment nor a successful live create, clone, power operation, configuration change or other mutation was tested. The browser UI was not certified by this retest. No identifying values of real resources, credentials or topology are included.

**Not certification of PVE compatibility or security.** The full isolated lab gate, live guest write enrollment, successful live management operations and live browser certification remain **not run**.
