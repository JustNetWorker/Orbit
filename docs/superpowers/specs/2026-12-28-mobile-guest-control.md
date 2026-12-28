# Orbit Web 6.11.0 mobile guest handoff

## Safety decision

A guest can be replaced between the last authorized read and a worker opening its configuration. None of the six [QEMU](https://git.proxmox.com/?p=qemu-server.git;a=blob;f=src/PVE/API2/Qemu.pm;hb=f3896e47bef4c01587ecd38656f1ef22d4d40e3e#l3752) or [LXC](https://git.proxmox.com/?p=pve-container.git;a=blob;f=src/PVE/API2/LXC/Status.pm;hb=045dd6d6a753f58cd5467d2be84f5d72325fdb78#l126) power methods accepts an expected guest identity. The standalone page also has no trusted login generation or native CSRF context. [GET access/ticket](https://git.proxmox.com/?p=pve-access-control.git;a=blob;f=src/PVE/API2/AccessControl.pm;hb=553c6e6df470348ae053cc142f8b86265e23cce7#l185) does not provide one. Matching permissions across two requests cannot prove account continuity.

Orbit mobile therefore issues **only same-origin GETs** with the browser's existing authorization, no caching or redirects. All commands, sign-in and CSRF processing stay inside Proxmox. No credential access, frame scraping, new backend, service worker, durable guest data, automatic retries or background checks. No command is queued even after confirmation. No change to Fleet or desktop controls.

## Journey

* Guests shows a single check button on eligible cards. Bind the first observation of node, type, numeric VMID, name, state and unique [UID and registration time](https://git.proxmox.com/?p=pve-guest-common.git;a=blob;f=src/PVE/GuestIdentity.pm;hb=72546145d88bc4321b1108c75eeab7fa1a297a64#l11). Incomplete identity, duplicate UID, template, offline or hidden parent, unknown state or lock leaves ordinary reads and general Proxmox access available.
* On demand, re-read inventory, configuration, pending changes, status and [exact guest permissions](https://git.proxmox.com/?p=pve-access-control.git;a=blob;f=src/PVE/RPCEnvironment.pm;hb=553c6e6df470348ae053cc142f8b86265e23cce7#l162). Both propagation flags grant a present privilege. Block pending changes, HA, pause, lock, inconsistent identity or unverified access. Offer Start for stopped guests, graceful shutdown or reboot for running guests. Warn about [possible forced stop during LXC reboot](https://git.proxmox.com/?p=pve-container.git;a=blob;f=src/PVE/LXC.pm;hb=045dd6d6a753f58cd5467d2be84f5d72325fdb78#l3420).
* Display site, node, type, VMID, guest and intent before explicit confirmation. Repeat checks and compare configuration digest. Consume the confirmation once and navigate in the same tab to the [native guest route](https://git.proxmox.com/?p=ui/pve-yew-mobile-gui.git;a=blob;f=src/main.rs;hb=0889b25b46b2a9a5d883f7550dfb9748767a58f0#l54) with no action parameter. Recheck account and guest there, especially after login. PVE Start may act immediately.
* Clear private data on denial, loss of context, navigation, or expiry. Reject superseded replies and backwards clocks. Keep the 16-second observation limit and 9-second request budget. Cancellation restores keyboard focus.
* On Tasks, compare a visible, structurally verified power UPID with fresh PVE evidence and the guest on demand. Distinguish task exit, present state and unknown causality. Never infer a reboot from running status, attribute an action to the current session, show owners or infer success from navigation.
* Provide bilingual iPhone instructions and a canonical mobile URL for portrait or landscape. Live HTTPS access and native sign-in are required. No offline promise.

All checks use synthetic fixtures or local packaging. No deployment, real guest operation, public release or change to main.
