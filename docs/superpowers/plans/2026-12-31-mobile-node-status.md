# Mobile node status implementation plan

Use Superpowers executing-plans. Work from PR 8 on a separate branch.

**Goal** — Make the selected node readable on a phone and fix reproducible stale-data and readback errors.
**Architecture** — Derive the mobile summary from the existing snapshot. Reconcile Fleet detail scope, action checks and replies against the original selection.
**Tech stack** — Python, plain JavaScript, Node tests and Playwright Chromium/WebKit.
**Spec** — [User-visible behavior](../specs/2026-12-31-mobile-node-status.md).

## Global constraints

Use synthetic data only. Preserve the API and all ACL, registration, native handoff and rollback safeguards. No release or deployment.

## Review focus

Check for contradictory pending values, revoked guest visibility during a delayed read, wrong destinations with matching job IDs, late replies after manual reconciliation and focus loss on a narrow viewport.

## Steps

- [x] Add failing Fleet action tests for contradictory status and pending evidence, then guard the common preflight in `fleet/orbitfleet/actions.py`. Run `python3 -m unittest discover -s fleet/tests`.
- [x] Reproduce stale maintenance, configuration and clone choices in the Fleet DOM tests. In `fleet/orbitfleet/web/fleet.js` check scope at request, refresh and display. Run `node --test tests/fleet-*.test.cjs`.
- [x] Test mismatched receipts, suspended requests and manual status checks before fixing readback. Run `node fleet/tests/browser.cjs` with local fixtures.
- [x] Add two-engine mobile regressions for focus and changed neighboring rows. Update `src/mobile.js`, preserving inventory reordering and live metric changes.
- [x] Test the actual mobile entry at 320 px with long names, missing data, language changes and expiry. Add the selected-node summary to Overview and Tasks. Run `python3 build.py` and `npm run test:mobile` in each engine.
- [x] Review all changes independently. Verify the clean commit, full suites, deterministic archives, exact offline rollback and delivery checksums.

## Review and verification

Review of `c071681` identified additional pending reads, a contradictory network preview, selection reuse and journal races. The fixes in `65ad4ab` include tests for those paths and the last read after VM and CT creation.

On the synthetic host, the 6.11.0 page installed from the archive passed 18 targeted scenarios per engine, including native guest destinations with no Orbit power POST. The packaged Fleet demo used local GETs. Two checkouts produced identical archives. With the update files unavailable, rollback restored the published 6.10.0 HTML byte for byte. Live PVE and physical iPhone checks remain open.
