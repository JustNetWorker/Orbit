# Mobile guest handoff implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal** — Prepare one clearly identified guest action in Orbit and transfer control safely to Proxmox.

**Architecture** — A pure policy module validates observations. The existing standalone shell owns the modal, timers, authorization lifetime and same-origin reads. Power changes stay entirely in PVE.

**Tech stack** — JavaScript, native dialog, Node test runner, Python builder, pinned Playwright Core and intercepted HTTPS fixtures.

**Spec** — [Mobile guest handoff](../specs/2026-12-28-mobile-guest-control.md)

## Global constraints

PVE 9, no new dependencies, GET only, bounded responses, 16 s freshness from request start, 9 s timeout, RU and EN, 44 px touch targets. No credentials, persistence of private data, post-login replay or live infrastructure. Keep existing desktop and Fleet behavior.

## Review focus

1. A replacement with the same VMID and name must invalidate the initial selection.
2. Rights changed during confirmation must block even a targeted link.
3. Late responses, repeated key activation, blur and a backwards clock must leave no reusable confirmation.
4. A successful task on a different registration or an already running VM must never prove a reboot.
5. At 320 px, in landscape and with unavailable storage, dialog controls and the iPhone shortcut must remain usable.

## Task 1 — Isolate the candidate and pin the migration

- [x] Update version assertions in `tests/test_{build,install,release,exact_migration}.py`. Add the published 6.10.0 HTML to `tests/fixtures` as XZ. Check the previous 6.9.3 and edited pages are refused. Run `python3 -m unittest discover -s tests` and observe a mismatch.
- [x] Set the numeric version to 6.11.0 in `build.py`, `manage.py`, wrapper, desk and demo metadata. Pin the exact 6.10.0 hash in the manager. Synchronize both READMEs and `docs/RELEASE.md`.
- [x] Run `python3 build.py`, repeat Python tests, run `python3 release.py` and `python3 release.py --check`. Commit the candidate metadata and generated pages.

## Task 2 — Test and implement guest policy

- [ ] In `tests/mobile-guest.test.cjs` reject missing, reused, stale and inconsistent registrations, state, HA, locks, changes and rights. Test accepted QEMU and LXC observations and exact paths. Run `node --test tests/mobile-guest.test.cjs` before implementation.
- [ ] Add `src/mobile-guest.js` to the wrapper build. Derive optional immutable targets in `src/mobile.js`. Implement `check(target, read, resources)` returning a verified digest and permitted intents, with exact-path ACL. Only a checked target can yield a native route.
- [ ] Build, run `npm test` and commit policy, tests and outputs.

## Task 3 — Prepare and confirm a native handoff

- [ ] Add `tests/mobile-guest-browser.cjs` to `package.json`. Observe missing controls from the ordinary installed URL. Test all six combinations, permission revocation, replacement, single-use confirmation, cancellation, focus, expiry, re-entry and narrow screens.
- [ ] In `src/mobile.js` and `src/mobile.css` add the bilingual dialog, single-flight checks, focus handling and native navigation. Check authorization and the original identity twice. Purge data on failure.
- [ ] Rebuild, run the browser fixture on Chromium and with `ORBIT_MOBILE_BROWSER=webkit`, run `npm test` and commit.

## Task 4 — Compare a task with current state

- [ ] Extend both mobile guest test files. Verify mismatched UPID, worker, owner, timestamp, registration, exit status and uptime yield no false success. Observe failures before implementing.
- [ ] In the same mobile modules attach private task evidence to valid archive entries. Verify the selected record again and read the current guest. State exactly what was observed. Never claim causality.
- [ ] Rebuild, run Node and both fixture engines, commit.

## Task 5 — iPhone entry and final verification

- [ ] Test a clean explicit mobile URL, denied storage, offline and re-entry in the browser fixture. Observe missing instructions. Add a bilingual disclosure on Overview and canonicalize the URL only on request.
- [ ] Update user documentation. Check Chromium and WebKit, commit tracked outputs, run CI-equivalent Python, Node, desktop, Fleet and package checks. Verify the patch tree, bundle import and independent review before delivery.
