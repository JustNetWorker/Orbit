# Orbit Web · 6.11.0 Candidate

**Mobile Orbit** checks a selected guest and opens its Proxmox page. You issue the actual command inside Proxmox. [How it works](#mobile-view).

> **Unpublished candidate.** Wait for a verified release bundle before installing 6.11.0. Updates require the exact HTML from [6.10.0-beta](https://github.com/JustNetWorker/Orbit/releases/tag/v6.10.0-beta).

> **Orbit Web (Native)** runs inside one existing PVE interface. **Orbit Fleet 7.2.0-beta** is a separate local multi-site dashboard and optional authenticated management companion; a Web update does not install or update Fleet. [Fleet user guide and capability matrix](https://github.com/JustNetWorker/Orbit/blob/main/fleet/README.md) · [Releases](https://github.com/JustNetWorker/Orbit/releases).

Orbit is a compact operations desk for Proxmox VE: guests, resource history, storage, hardware inventory and native consoles in one self-hosted HTML page. No separate account, hosted service, telemetry or API key. [Руководство на русском](README.ru.md).

![Orbit dashboard with synthetic guests and a synthetic node](docs/overview-en.png)

## Try it without Proxmox

**[Open the interactive Orbit Web demo](https://justnetworker.github.io/Orbit/#en)** · **[Previous offline demo (6.9.1)](https://github.com/JustNetWorker/Orbit/releases/download/v6.9.1-beta/orbit-demo.html)**

The hosted preview runs entirely in your tab using fictional data. No sign-in, PVE connection, or saved preferences. If Pages is unavailable, download the standalone file, verify it against the release’s trusted external `SHA256SUMS`, and open it locally. This previews **Orbit Web**, not Fleet’s authenticated management console.

The downloaded file works without an Internet connection or a web server. Explore fictional VM/LXC guests, CPU/memory/storage/network charts, PCI inventory, themes and **EN / RU**. The demo cannot contact or control a real host.

![Standalone Orbit demo with synthetic data](docs/demo-en.png)

## Quick start: install on a test node

**Requirements:** a locally installed Proxmox VE 9.x node with working native HTTPS, Python 3 (3.9+), GNU coreutils, unzip and administrative access. The manager checks the local `pve-manager` package family; this beta is not certified for every 9.x build. Start on a test node and do not install during PVE upgrades or concurrent manual edits.

### 1. Get and verify the release

The following instructions apply only after the release gate above is satisfied. At this candidate stage no published 6.11.0 assets are established. Only then open [GitHub Releases](https://github.com/JustNetWorker/Orbit/releases) and use the exact **Orbit Web** 6.11.0 assets, not a Fleet release. If a verified 6.11.0 bundle and its independent checksums are not available, stop here; do not substitute another release. Download **`Orbit-Web-6.11.0.zip`** and the external **`SHA256SUMS`** into a new private download directory on the test node. This is the prepared installation bundle, **not** GitHub's automatic “Source code (zip)” download. The source archive is for development and does not contain the external release checksum list.

Obtain the checksum list from a trusted source independently of the ZIP. A checksum from the same untrusted ZIP is not proof of authenticity. Inspect the checksum entries before using them. In the download directory, verify the archive before extracting any code:

```sh
grep -E '^[0-9a-f]{64}  Orbit-Web-6\.11\.0\.zip$' SHA256SUMS |
  sha256sum -c - &&
  unzip Orbit-Web-6.11.0.zip
```

Continue only if the ZIP reports `OK` and extraction succeeds. Keep the external checksum file and verified bundle for later status checks or removal.

### 2. Check the bundle and existing installation

Run these commands from the same download directory:

```sh
cd Orbit-Web-6.11.0 &&
ORBIT_SHA="$(awk '$2 == "orbit.html" {print $1}' ../SHA256SUMS)" &&
python3 manage.py check --sha256 "$ORBIT_SHA"
```

The check must succeed before any privileged command. It verifies the HTML against the independently trusted hash and checks the local manifest/file consistency; it does not authenticate its own Python code or independently sign the demo. This is why ZIP verification is essential.

Now check the node:

```sh
sudo python3 manage.py status --sha256 "$ORBIT_SHA"
```

### 3. Install or update

If status reports the public page is **absent**, install:

```sh
sudo python3 manage.py install --sha256 "$ORBIT_SHA" &&
sudo python3 manage.py status --sha256 "$ORBIT_SHA"
```

If status reports the exact pinned predecessor **6.10.0**, the installed HTML matches the pinned predecessor SHA-256 `ea77c8d7ea71ef53da6ed4ff754f46d26b502bc49f258e70d25b3ad8d4e2e0fd`. This is the **old** digest, not `ORBIT_SHA`. Back it up, then update. Choose a unique backup ID if this one already exists:

```sh
sudo python3 manage.py backup --backup before-6-10-0 &&
sudo python3 manage.py update --backup before-6-10-0 --sha256 "$ORBIT_SHA" &&
sudo python3 manage.py status --sha256 "$ORBIT_SHA"
```

Stop if any command fails, or if status reports an unknown or modified installation; do not overwrite it. An already verified 6.11.0 needs no installation. This manager has no direct update path from 6.9.3, 6.9.1, 6.9, 6.8, a private build or a customized page. Do not remove or rename an unrecognized page to force installation.

### 4. Open Orbit

Open **`/pve2/js/orbit-public.html`** on the same HTTPS address and port you normally use for Proxmox. Use the existing native PVE login. Open directly rather than embedding the page. The native interface at `/` stays available; each cluster node needs its own installation. Select **EN** in Orbit's header/tool row for English or **RU** for Russian. Native Proxmox language settings are separate.

## Roll back or remove

Use the verified 6.11.0 bundle and the same trusted `ORBIT_SHA` (repeat step 2 if opening a new terminal).

To restore the exact pinned 6.10.0 from the backup created in step 3, use its exact ID:

```sh
sudo python3 manage.py rollback --backup before-6-10-0 --sha256 "$ORBIT_SHA" &&
sudo python3 manage.py status --sha256 "$ORBIT_SHA"
```

Alternatively, to remove a currently verified 6.11.0 installation:

```sh
sudo python3 manage.py uninstall --sha256 "$ORBIT_SHA" &&
sudo python3 manage.py status --sha256 "$ORBIT_SHA"
```

This does not remove a restored 6.10.0. The manager changes only `/usr/share/pve-manager/js/orbit-public.html`; stock Proxmox and unrelated panels remain untouched. Backups in the private `/var/lib/orbit-web` directory are retained. The manager refuses unknown, modified, linked or unexpected files. Install and backup require atomic no-replace rename support; update and rollback use staged atomic replacement. If an interruption leaves a staging file, inspect it rather than forcing a retry. The manager lock does not protect against independent root or package operations. No network download, automatic update, package change, service restart or guest action is performed by the installer.

## Mobile view

Open `/pve2/js/orbit-public.html?view=mobile` at your PVE HTTPS origin. Use `?view=desktop` for the existing desktop. Mobile uses the current browser's read access. Sign in through Proxmox.

On **Overview** and **Tasks**, the node selector shows the full node name and its status. CPU and RAM refer to that node. A dash means the reading is unavailable. A value of 0% is a reading. If the node is offline or its status is unknown, check it in **Proxmox ↗**. If no nodes are visible, check which nodes your account can see there. The task archive has its own access check.

**Mobile compatibility.** [Proxmox introduced guest identity in PVE 9.3](https://github.com/proxmox/pve-docs/blob/master/vzdump.adoc#guest-identity). Existing guests receive `uid` and `rtime` the first time a 9.3+ node writes their configuration. Orbit checks the returned fields per guest and never writes configuration to obtain them.

| Guest data | Mobile Orbit behavior |
| --- | --- |
| PVE 9.2.x, or any QEMU/LXC guest missing `uid` or `rtime` | Read-only inventory within your permissions. **Proxmox ↗** opens the native root. No checked guest link. |
| PVE 9.3+ with matching `uid` and `rtime` | Eligible QEMU and LXC guests can open their native guest page after two successful state and permission checks. |

Both cases use synthetic browser fixtures with zero Orbit power POSTs. Live PVE and physical iPhone Safari, Home Screen and VoiceOver checks are pending.

1. In **Guests**, select **Check actions**. The check requires an online visible node, a unique registration UID and time, verified state, VM.Audit and VM.PowerMgmt. Use **Proxmox ↗** directly if evidence is missing or inconsistent, or for HA, locked guests or pending changes. Observations expire within 16 seconds. Refresh after leaving the window.
2. Choose **Start** for a stopped guest or **Graceful shutdown** or **Reboot** for a running guest. Review the origin, node, QEMU or LXC, VMID, name and action. Confirmation checks again and opens the guest page in the same tab. Orbit sends no command.
3. Check the account and guest again in PVE. Sign-in can take you to the dashboard. Start in PVE can be immediate. Use Shutdown with force stop off for graceful shutdown. Native LXC reboot can force-stop a container on timeout.
4. If the result is uncertain, inspect PVE tasks before retrying. In Orbit, use **Tasks → Compare with guest** on an eligible archived job to check the exact UPID and current state. Even a match cannot prove a reboot or attribute the task to your session. The archive covers up to 50 entries in the last day on the selected node.

**Reading task results.** Cards show the end time and duration in seconds. **Task error** means the archive explicitly reported an error. **Unknown outcome** means Orbit could not classify the result. Check details in Proxmox before retrying. Incomplete entries are counted separately. If the archive denies access, select another visible node if available. A lost session clears the view. Sign in through **Proxmox ↗** and refresh.

**iPhone.** Expand the iPhone help on **Overview**. Select **Prepare address** if it appears to keep mobile mode in landscape. In Safari, use [Share → Add to Home Screen → Add](https://support.apple.com/guide/iphone/iphea86e5236/ios). The shortcut needs a network connection and HTTPS. Sign-in may be required again. Orbit does not save your session or install a service worker.

## What Orbit can do

- View guests across a cluster; select an operations node, search, filter and star resources for the current session.
- The Native guest overview can combine an exact node, an exact tag (or **No tags reported**), type, status and text. Counts describe only guests visible to your account. If a selected node or tag disappears, the list stays narrowed until you choose another value or **Reset filters**. A temporary permission denial also clears its label but keeps the corresponding filter narrowed when inventory returns. These filters use the current list, make no requests and are not saved.
- Source preview: open **Maintenance worksheet** to compare up to three filtered, visible VM/LXC guests. The comparison uses reported vCPU/RAM allocations, total disk capacity, state and tags; it is not a backup or readiness test. When registration UID/time are missing, the selection is explicitly a snapshot, retained only while reported fields stay unchanged and for at most 16 seconds from capture. The worksheet clears on stale data, denied access, hiding or leaving it; selections are never saved.
- Compare CPU, memory, storage and traffic over time using native PVE data. The resource planner simulates allocations; it does not provision guests. Job history does **not** prove backup restorability.
- Use Theme Studio to adjust light and dark palettes, text, surfaces, borders, brand/status colours, charts and gradients; preview, reset, export or import validated JSON. The native Proxmox view keeps its own theme.
- Driver Center reads kernel and PCI inventory only. Driver and IOMMU group information depends on the PVE API. “Not reported” does not mean “driver missing”; VFIO binding does not prove guest assignment. No shell, probing, DKMS rebuild or driver installation.
- Settings selects a diagnostics node and a 3, 5 or 10 second guest refresh interval. Applying reloads Orbit.
- On desktop, open native consoles. Eligible guest start and graceful shutdown require confirmation and the signed-in user's permissions, as well as sufficient guest identity, registration time, configuration and observed state evidence. Orbit is **not read-only**; use an appropriately scoped PVE account.

Orbit language can be switched outside open dialogs and pending actions. With selected guests in Memory Planner, switching language requires confirmation before clearing the local calculation.

## Development & local tests (Git checkout only)

Use source code, not the prebuilt installation ZIP. Python 3.9+ builds both standalone files with no dependencies:

```sh
python3 build.py
node --test tests/*.test.cjs
python3 -m unittest discover -s tests -p 'test_*.py'
```

For the browser suite, use Node.js 20+ and the locked test dependencies. On a development machine:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run install:chromium
npm run test:browser
```

With the matching Playwright WebKit installed, run the same mobile fixtures in WebKit using `ORBIT_MOBILE_BROWSER=webkit npm run test:mobile`.

If compatible Chromium is already installed, you can skip the download and set `CHROMIUM_EXECUTABLE` to its path. Optional: `ORBIT_SMOKE_SCREENSHOT=1 npm run test:browser` refreshes the synthetic screenshots. CI builds the files twice, verifies checksums, and runs both unit and browser tests with read-only repository permissions. Browser tests never require an actual Proxmox login.

For maintainers: after reviewing the source, running tests and collecting the synthetic screenshots, run `python3 release.py` to produce the installation ZIP, standalone HTML assets and external `SHA256SUMS` in `release/`. Run `python3 release.py --check` to verify files match reviewed inputs. Neither command publishes anything. [Release notes](docs/RELEASE.md).

## Boundaries and licence

The preview ships no private host collector, personal exam/workload modules, hardware tuning or vendor driver manager. No root-shell automation or background export is installed. Real host compatibility, consoles and permissions require separate evaluation. Private datasets, endpoints and build history are not distributed.

Icons: [third-party notices](THIRD_PARTY_NOTICES.txt). Orbit is independent and is not endorsed by Proxmox Server Solutions GmbH. No Proxmox UI libraries are redistributed: the wrapper uses the installation's existing interface. Orbit's original code is [MIT licensed](LICENSE); third-party terms remain in effect.
