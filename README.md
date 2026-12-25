# Orbit Web · 6.9 Public Beta

A compact operations desk for Proxmox VE. Switch between a guest overview, resource history, storage and the native interface without a separate account. Self-hosted, one HTML file, no hosted service, telemetry or API key. Orbit supports English and Russian; you can switch at any time outside an open dialog or pending action. The existing native Proxmox interface retains its own language. The first run defaults to Russian: choose **EN** in the header/tool row. Changing language with selected guests in Memory Planner asks before clearing the local calculation. [Руководство на русском](README.ru.md).

![Orbit dashboard showing synthetic guests and a synthetic node, not a real installation](docs/overview-en.png)

### Try the independent demo

Open [orbit-demo.html](dist/orbit-demo.html) directly in a modern browser (available inside the installation ZIP and as a separate release asset). Choose **EN** or **RU** in the demo header. No host, server login, web server, token or Internet access is needed. It shows fictional guests, CPU/memory/storage/network graphs and a PCI inventory. Try filtering guests, selecting a graph range, a light or dark appearance, colour presets and both languages. These are **demo data, not a connection to Proxmox**. The demo has no console or power controls that can contact a host, and it stores only validated local appearance/language preferences.

![Standalone Orbit demo with synthetic data](docs/demo-en.png)

### What you can do

- See guests across the cluster; select a node for the operations desk and historical charts. Filter VM/LXC state, inspect configurations, search and star visible resources for the current session.
- Compare CPU, memory, storage and traffic over time from native Proxmox RRD data. The resource planner simulates allocations; it does not provision guests. Job history is evidence of a reported task, **not** of a successfully restorable backup.
- **Theme Studio** (Палитра): adjust light and dark palettes, text and surfaces, borders, brand and status colours, charts and gradients, with live preview. Save locally, cancel, reset, export or import a validated JSON palette. The native Proxmox view keeps its own theme. These controls cover Orbit’s theme roles, not every native widget or third-party console.
- **Driver Center** (Драйверы): read the node kernel and PCI inventory. See driver and IOMMU group *if the PVE API supplies them*. “Not reported” is not “driver missing”. A device bound to VFIO is not proof of guest assignment. No shell, probing, DKMS rebuild, driver installation or changes to the node.
- **Settings** (Настройки): pick the diagnostics node from the current inventory, or use automatic selection; set guest-list refresh to 3, 5 or 10 seconds. Stored only for this HTTPS origin; applying reloads Orbit.
- Open native consoles. Eligible guest start and graceful shutdown require explicit confirmation; the server still checks the signed-in user’s permissions. Orbit also requires sufficient UID, registration time, configuration and observed state evidence; power actions can therefore be unavailable for some guests. Orbit as a whole is **not** read-only. Use an appropriately scoped PVE account.

### Install alongside Proxmox

Target: PVE web interface major version 9. The manager checks the local installed `pve-manager` package in dpkg; this is a version-family gate, **not certification for all 9.x releases**. Browser verification uses a synthetic PVE fixture. Use a test node first, with a working native UI at `/` and valid TLS. Do not run during PVE upgrades or concurrent manual edits to Orbit.

From a fresh download directory obtain the release ZIP and the external `SHA256SUMS` through a trusted channel. Before extracting or running privileged code, compute the archive hash and compare it with the independently trusted ZIP checksum.

```sh
sha256sum Orbit-Web-6.9.zip
# Proceed only after the checksum matches the trusted ZIP line:
unzip Orbit-Web-6.9.zip
cd Orbit-Web-6.9
```

The external checksum list also includes the two standalone downloadable HTML assets. Also obtain the trusted SHA256 of the specific `dist/orbit.html` asset; set it in the variable below, replacing the placeholder (64 lowercase hexadecimal characters). A digest pulled from the same untrusted ZIP is not independent verification. `manage.py check` verifies the HTML against your supplied digest and checks the local manifest/file consistency; it does not authenticate its own Python code or independently sign the demo.

**Check and fresh install**

```sh
ORBIT_SHA='<trusted 6.9 orbit.html SHA256>'
python3 manage.py check --sha256 "$ORBIT_SHA"
sudo python3 manage.py status
sudo python3 manage.py install --sha256 "$ORBIT_SHA"
```

Open **`/pve2/js/orbit-public.html`** on that node's normal HTTPS origin and port. Use the existing native Proxmox login; no separate credential store. Open directly (not embedded). The normal PVE UI at `/` remains available. Additional nodes need an installation of their own.

**Upgrade only the exact public 6.8**

```sh
sudo python3 manage.py backup --backup before-6-9
sudo python3 manage.py update --backup before-6-9 --sha256 "$ORBIT_SHA"
sudo python3 manage.py status --sha256 "$ORBIT_SHA"
```

The backup ID is unique (use a new identifier if it already exists). The manager pins the original 6.8 hash and refuses modified or unknown installations. It adds a 0600 backup under the 0700 directory `/var/lib/orbit-web` and requires that verified backup for update. Preserve it until you have verified the new UI.

**Rollback or remove**

```sh
# Restore the known 6.8 from the specified backup:
sudo python3 manage.py rollback --backup before-6-9 --sha256 "$ORBIT_SHA"
# OR remove a still-installed verified 6.9 (not the restored 6.8):
sudo python3 manage.py uninstall --sha256 "$ORBIT_SHA"
```

Commands operate on a single public HTML file, never the existing native or unrelated Orbit panel. Fresh installation and backup publish the staged file with an atomic no-replace rename rather than a hard link. Linux filesystems without supported no-replace rename are refused. Update and rollback use a staged atomic replacement. An interruption before commit may leave a temporary staging file, so review any leftover file rather than forcing a retry. The backup remains available even after rollback; retain the exact 6.9 digest and manager. An unknown, changed, nonregular or linked file is refused. A manager lock serializes manager invocations, not independent root or package operations. No network download, automatic update, package change, service restart or guest action occurs.

### Development & local tests (Git checkout only)

Use a source checkout of Orbit (not the installation ZIP which intentionally contains no build/test sources). Python 3.9+ builds both standalone files with no dependencies.

```sh
python3 build.py
node --test tests/*.test.cjs
python3 -m unittest discover -s tests -p 'test_*.py'
```

The optional browser test needs Node.js 20+, `playwright-core` with `routeWebSocket` (1.48+), and compatible local Chromium. Supply a Playwright Chromium via its cache, or set `CHROMIUM_EXECUTABLE` to its executable. Run `node tests/browser-smoke.cjs`. Set `ORBIT_SMOKE_SCREENSHOT=1` to regenerate the synthetic PVE screenshots. Run `node tests/demo-browser.cjs` for the standalone demo. Browser tests use an intercepted `.invalid` origin, isolated browser contexts and fake data; no real Proxmox login or infrastructure is required.

For maintainers only, after reviewing the source, running tests and collecting the synthetic screenshots, run `python3 release.py` to create a reproducible installation ZIP, both standalone HTML files and an external SHA256 list for all three; `python3 release.py --check` verifies that the local archive matches the reviewed inputs. The installation ZIP contains the built assets, manager, notices and documentation; development sources belong in the repository. No publication is performed by either command.

### Boundaries

This standalone public preview ships **no** host collector, personal exam/workload modules, hardware tuning or vendor driver manager. No root-shell automation or background export is installed. Power actions are opt-in, not exercised on a live host by these tests. PCI data and kernel schema vary by PVE release and permissions; absence, denial, stale data and empty measurements are distinguished where possible. Private datasets, real endpoints and build history are not distributed.

Icons: see [third-party notices](THIRD_PARTY_NOTICES.txt). Proxmox VE is a product of Proxmox Server Solutions GmbH. Orbit is independent and is not endorsed by Proxmox. No Proxmox UI libraries are redistributed: the wrapper uses the installation’s existing interface. Orbit’s original code is licensed under the [MIT License](LICENSE). Third-party notices and corresponding terms remain in effect.
