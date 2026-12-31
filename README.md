# Orbit Web · 6.10.0 public beta

**Mobile beta.** Append `?view=mobile` to the installed Orbit URL to open the read-only view. If you need a session, choose **Proxmox ↗**, sign in there and return to Orbit. Press **↻ Refresh** to reload the visible data. Use `?view=desktop` for the Orbit desktop interface.

> **Published beta.** Start with the offline demo or a disposable test node. The published ZIP still contains the original candidate guides. Use this updated guide and the [Orbit Web 6.10.0 beta release notes](https://github.com/JustNetWorker/Orbit/releases/tag/v6.10.0-beta). Do not install unverified files or overwrite an unknown installation.

> **Orbit Web (Native)** runs inside one existing PVE interface. **Orbit Fleet 7.2.0-beta** is a separate local multi-site dashboard and optional authenticated management companion; a Web update does not install or update Fleet. [Fleet user guide and capability matrix](https://github.com/JustNetWorker/Orbit/blob/main/fleet/README.md) · [Releases](https://github.com/JustNetWorker/Orbit/releases). The release notes record a limited Safari check on macOS with a disposable PVE 9.2.2 node. It showed CPU, RAM, an empty guest list and 30 tasks. The temporary installation was removed. Physical iPhone Safari, VoiceOver and production or security certification remain unverified.

Orbit is a compact operations desk for Proxmox VE: guests, resource history, storage, hardware inventory and native consoles in one self-hosted HTML page. No separate account, hosted service, telemetry or API key. [Руководство на русском](README.ru.md).

![Orbit dashboard with synthetic guests and a synthetic node](docs/overview-en.png)

## Try it without Proxmox

**[Download the 6.10.0 offline demo](https://github.com/JustNetWorker/Orbit/releases/download/v6.10.0-beta/orbit-demo.html)** · **[SHA256SUMS](https://github.com/JustNetWorker/Orbit/releases/download/v6.10.0-beta/SHA256SUMS)** · [Optional hosted preview](https://justnetworker.github.io/Orbit/#en)

Download the demo and its trusted external checksum list from the same release into a new folder. Run the command for your system in that folder.

- Linux — `grep -E '^[0-9a-f]{64}  orbit-demo\.html$' SHA256SUMS | sha256sum -c -`
- macOS — `grep -E '^[0-9a-f]{64}  orbit-demo\.html$' SHA256SUMS | shasum -a 256 -c -`

Open `orbit-demo.html` only if the command succeeds and prints `orbit-demo.html: OK`. The demo uses fictional data and may save display preferences locally. It needs no sign-in or PVE connection. It previews Orbit Web. Fleet management and live mobile guest and task views are separate.

The downloaded file works without an Internet connection or a web server. Explore fictional VM/LXC guests, CPU/memory/storage/network charts, PCI inventory, themes and **EN / RU**. The demo cannot contact or control a real host.

![Standalone Orbit demo with synthetic data](docs/demo-en.png)

## Quick start: install on a test node

**Requirements:** a locally installed Proxmox VE 9.x node with working native HTTPS, Python 3 (3.9+), GNU coreutils, unzip and administrative access. The manager checks the local `pve-manager` package family; this beta is not certified for every 9.x build. Start on a test node and do not install during PVE upgrades or concurrent manual edits.

### 1. Get and verify the release

Use the exact **Orbit Web** [6.10.0-beta release](https://github.com/JustNetWorker/Orbit/releases/tag/v6.10.0-beta), not a Fleet release. If a verified 6.10.0 bundle and its independent checksums are not available, stop here; do not substitute another release. Download **[Orbit-Web-6.10.0.zip](https://github.com/JustNetWorker/Orbit/releases/download/v6.10.0-beta/Orbit-Web-6.10.0.zip)** and the external **[SHA256SUMS](https://github.com/JustNetWorker/Orbit/releases/download/v6.10.0-beta/SHA256SUMS)** into a new private download directory on the test node. This is the prepared installation bundle, **not** GitHub's automatic “Source code (zip)” download. The source archive is for development and does not contain the external release checksum list.

Obtain the checksum list from a trusted source independently of the ZIP. A checksum from the same untrusted ZIP is not proof of authenticity. Inspect the checksum entries before using them. In the download directory, verify the archive before extracting any code:

```sh
grep -E '^[0-9a-f]{64}  Orbit-Web-6\.10\.0\.zip$' SHA256SUMS |
  sha256sum -c - &&
  unzip Orbit-Web-6.10.0.zip
```

Continue only if the ZIP reports `OK` and extraction succeeds. Keep the external checksum file and verified bundle for later status checks or removal.

### 2. Check the bundle and existing installation

Run these commands from the same download directory:

```sh
cd Orbit-Web-6.10.0 &&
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

If status reports the exact pinned predecessor **6.9.3**, the installed HTML matches the pinned predecessor SHA-256 `2b90379213cd2ff47cfc2878a7985ab05dd470e72f8e90711855c8fc39af4d2c`. This is the **old** digest, not `ORBIT_SHA`. Back it up, then update. Choose a unique backup ID if this one already exists:

```sh
sudo python3 manage.py backup --backup before-6-9-3 &&
sudo python3 manage.py update --backup before-6-9-3 --sha256 "$ORBIT_SHA" &&
sudo python3 manage.py status --sha256 "$ORBIT_SHA"
```

Stop if any command fails, or if status reports an unknown or modified installation; do not overwrite it. An already verified 6.10.0 needs no installation. This manager has no direct update path from 6.9.1, 6.9, 6.8, a private build or a customized page. Do not remove or rename an unrecognized page to force installation.

### 4. Open Orbit

Open **`/pve2/js/orbit-public.html`** on the same HTTPS address and port you normally use for Proxmox. Use the existing native PVE login. Open directly rather than embedding the page. The native interface at `/` stays available; each cluster node needs its own installation. Select **EN** in Orbit's header/tool row for English or **RU** for Russian. Native Proxmox language settings are separate.

## Roll back or remove

Use the verified 6.10.0 bundle and the same trusted `ORBIT_SHA` (repeat step 2 if opening a new terminal).

To restore the exact pinned 6.9.3 from the backup created in step 3, use its exact ID:

```sh
sudo python3 manage.py rollback --backup before-6-9-3 --sha256 "$ORBIT_SHA" &&
sudo python3 manage.py status --sha256 "$ORBIT_SHA"
```

Alternatively, to remove a currently verified 6.10.0 installation:

```sh
sudo python3 manage.py uninstall --sha256 "$ORBIT_SHA" &&
sudo python3 manage.py status --sha256 "$ORBIT_SHA"
```

This does not remove a restored 6.9.3. The manager changes only `/usr/share/pve-manager/js/orbit-public.html`; stock Proxmox and unrelated panels remain untouched. Backups in the private `/var/lib/orbit-web` directory are retained. The manager refuses unknown, modified, linked or unexpected files. Install and backup require atomic no-replace rename support; update and rollback use staged atomic replacement. If an interruption leaves a staging file, inspect it rather than forcing a retry. The manager lock does not protect against independent root or package operations. No network download, automatic update, package change, service restart or guest action is performed by the installer.

## What Orbit can do

- View guests across a cluster; select an operations node, search, filter and star resources for the current session.
- The Native guest overview can combine an exact node, an exact tag (or **No tags reported**), type, status and text. Counts describe only guests visible to your account. If a selected node or tag disappears, the list stays narrowed until you choose another value or **Reset filters**. A temporary permission denial also clears its label but keeps the corresponding filter narrowed when inventory returns. These filters use the current list, make no requests and are not saved.
- Open **Maintenance worksheet** to compare up to three filtered, visible VM/LXC guests. The comparison uses reported vCPU/RAM allocations, total disk capacity, state and tags; it is not a backup or readiness test. When registration UID/time are missing, the selection is explicitly a snapshot, retained only while reported fields stay unchanged and for at most 16 seconds from capture. The worksheet clears on stale data, denied access, hiding or leaving it; selections are never saved.
- Compare CPU, memory, storage and traffic over time using native PVE data. The resource planner simulates allocations; it does not provision guests. Job history does **not** prove backup restorability.
- Use Theme Studio to adjust light and dark palettes, text, surfaces, borders, brand/status colours, charts and gradients; preview, reset, export or import validated JSON. The native Proxmox view keeps its own theme.
- Driver Center reads kernel and PCI inventory only. Driver and IOMMU group information depends on the PVE API. “Not reported” does not mean “driver missing”; VFIO binding does not prove guest assignment. No shell, probing, DKMS rebuild or driver installation.
- Settings selects a diagnostics node and a 3, 5 or 10 second guest refresh interval. Applying reloads Orbit.
- Open native consoles. Eligible guest start and graceful shutdown require confirmation and the signed-in user's permissions, as well as sufficient guest identity, registration time, configuration and observed state evidence. Orbit is **not read-only**; use an appropriately scoped PVE account.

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

If compatible Chromium is already installed, you can skip the download and set `CHROMIUM_EXECUTABLE` to its path. Optional: `ORBIT_SMOKE_SCREENSHOT=1 npm run test:browser` refreshes the synthetic screenshots. CI builds the files twice, verifies checksums, and runs both unit and browser tests with read-only repository permissions. Browser tests never require an actual Proxmox login.

For a local build, `python3 release.py` generates the ZIP, standalone HTML files and external `SHA256SUMS` under `release/`. Use `python3 release.py --check` to verify that they match your checkout. This does not publish files. The published ZIP includes the guides from the original tag, so later documentation edits change the local ZIP digest. [Published release notes](https://github.com/JustNetWorker/Orbit/releases/tag/v6.10.0-beta).

## Boundaries and licence

The preview ships no private host collector, personal exam/workload modules, hardware tuning or vendor driver manager. No root-shell automation or background export is installed. Real host compatibility, consoles and permissions require separate evaluation. Private datasets, endpoints and build history are not distributed.

Icons: [third-party notices](THIRD_PARTY_NOTICES.txt). Orbit is independent and is not endorsed by Proxmox Server Solutions GmbH. No Proxmox UI libraries are redistributed: the wrapper uses the installation's existing interface. Orbit's original code is [MIT licensed](LICENSE); third-party terms remain in effect.
