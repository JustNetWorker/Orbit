# Orbit Web · 6.8 Public Beta

A compact operations desk for Proxmox VE. Switch between a guest overview, resource history, storage and the native interface without a separate account. Self-hosted, one HTML file, no hosted service, telemetry or API key. The interface is currently in Russian. [Руководство на русском](README.ru.md).

![Orbit dashboard showing synthetic guests and a synthetic node, not a real installation](docs/preview.png)

### What you can do

- See guests across the cluster; select a node for the operations desk and historical charts. Filter VM/LXC state, inspect configurations, search and star visible resources for the current session.
- Compare CPU, memory, storage and traffic over time from native Proxmox RRD data. The resource planner simulates allocations; it does not provision guests. Job history is evidence of a reported task, **not** of a successfully restorable backup.
- **Theme Studio** (Палитра): adjust light and dark palettes, text and surfaces, borders, brand and status colours, charts and gradients, with live preview. Save locally, cancel, reset, export or import a validated JSON palette. The native Proxmox view keeps its own theme. These controls cover Orbit’s theme roles, not every native widget or third-party console.
- **Driver Center** (Драйверы): read the node kernel and PCI inventory. See driver and IOMMU group *if the PVE API supplies them*. “Not reported” is not “driver missing”. A device bound to VFIO is not proof of guest assignment. No shell, probing, DKMS rebuild, driver installation or changes to the node.
- **Settings** (Настройки): pick the diagnostics node from the current inventory, or use automatic selection; set guest-list refresh to 3, 5 or 10 seconds. Stored only for this HTTPS origin; applying reloads Orbit.
- Open native consoles. Eligible guest start and graceful shutdown require explicit confirmation; the server still checks the signed-in user’s permissions. Orbit as a whole is **not** read-only. Use an appropriately scoped PVE account.

### Install alongside Proxmox

Designed for the PVE 9 web interface. This public build has been tested with a **synthetic PVE browser fixture**, not certified against a live version or production cluster. Try a test node first. Python 3.9+ builds the file without external dependencies.

1. Copy the reviewed release folder to a test node. In that folder run:
   ```sh
   python3 build.py
   (cd dist && sha256sum -c SHA256SUMS)
   sudo python3 manage.py install
   ```
2. On that same node's normal HTTPS origin and port, visit **`/pve2/js/orbit-public.html`**. For example, `https://<your-node>:8006/pve2/js/orbit-public.html`. Use the native Proxmox login form; Orbit does not collect credentials. Open directly, not embedded in another site. Trust your server’s normal valid TLS certificate.
3. Click **Палитра**, **Драйверы** or **Настройки** below the header. If Orbit cannot attach to the native UI, use the normal Proxmox page at `/`. No service restart is needed.

Install adds only `/usr/share/pve-manager/js/orbit-public.html` and **refuses to overwrite any file**. It does not patch stock assets, add a daemon, modify guest configuration or enable interfaces. In a cluster this file is per node; preferences are per browser origin. Opening from a file URL or generic static host does not connect to your cluster.

**Remove using the same build:** `sudo python3 manage.py uninstall`. It only removes the named, byte-identical public asset. If the file is different or a link, it stops; inspect it rather than forcing removal. To upgrade, use the previous release to uninstall, then install the reviewed new one. The checksum detects damage; it is not a signature. A PVE upgrade may change the native UI and require a compatible Orbit version.

### Development & local tests

```sh
python3 build.py
node --test tests/*.test.cjs
python3 -m unittest discover -s tests -p 'test_*.py'
```

The optional browser test needs Node.js 20+, `playwright-core` with `routeWebSocket` (1.48+), and compatible local Chromium. Supply a Playwright Chromium via its cache, or set `CHROMIUM_EXECUTABLE` to its executable. Run `node tests/browser-smoke.cjs`. Set `ORBIT_SMOKE_SCREENSHOT=1` to regenerate the synthetic screenshot. Browser tests use an intercepted `.invalid` origin, isolated browser contexts and fake data; no real Proxmox login or infrastructure is required.

### Boundaries

This standalone public preview ships **no** host collector, personal exam/workload modules, hardware tuning or vendor driver manager. No root-shell automation or background export is installed. Power actions are opt-in, not exercised on a live host by these tests. PCI data and kernel schema vary by PVE release and permissions; absence, denial, stale data and empty measurements are distinguished where possible. Private datasets, real endpoints and build history are not distributed.

Icons: see [third-party notices](THIRD_PARTY_NOTICES.txt). Proxmox VE is a product of Proxmox Server Solutions GmbH. Orbit is independent and is not endorsed by Proxmox. No Proxmox UI libraries are redistributed: the wrapper uses the installation’s existing interface. Orbit’s original code is licensed under the [MIT License](LICENSE). Third-party notices and corresponding terms remain in effect.
