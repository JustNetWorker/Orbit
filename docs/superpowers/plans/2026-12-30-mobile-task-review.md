# Mobile evidence and Fleet selection implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal** — Reject stale mobile observations and Fleet selections and explain incomplete task checks.

**Architecture** — Keep policy in the existing guest module, clocks and rendering in the mobile shell, and Fleet selection checks in the client. Rebuild the tracked Web page after changes.

**Tech Stack** — Plain JS, Node tests, Playwright Core, Python builders.

**Spec** — [Mobile evidence and Fleet selection lifetime](../specs/2026-12-30-mobile-task-review.md)

## Global constraints

Mobile same-origin GET only, native login and actions, no private persistence, RU/EN, existing install and rollback. Synthetic data only.

## Review focus

1. A lock seen by just one read invalidates confirmation.
2. Cancellation after clock changes or a late response must clear all private rows.
3. Ambiguous task identity and response latency must never support a boot.
4. An archive denial must not be announced as an empty result.
5. A pending Fleet reply must stay invalid after access returns.

### Task 1 — Guard the mobile snapshot and guest

- [x] Reproduce pending lock/template conflicts in `tests/mobile-guest.test.cjs` and delayed timers, clock rollback and cancellation in `tests/mobile-guest-browser.cjs`.
- [x] Tighten `validateConfig` in `src/mobile-guest.js` and the refresh, dialog and expiry guards in `src/mobile.js`. Keep the original deadline.
- [x] Run `python3 build.py`, `npm test` and `npm run test:mobile`. Commit source, tests and regenerated `dist`.

### Task 2 — Explain the task evidence

- [x] In the same tests cover invalid worker IDs, conflicting terminal times, a delayed status read and distinct archive errors through the installed entry.
- [x] Update `tasks`, `readback` and the bilingual status region in the mobile modules. Keep unknown evidence inconclusive. Update both READMEs and `docs/RELEASE.md`.
- [x] Repeat the Web checks in Chromium and WebKit and commit source, docs, tests and outputs.

### Task 3 — Keep Fleet plans and checklists current

- [x] Reproduce late responses and revoked selections with `tests/fleet-inventory.test.cjs` using intercepted replies.
- [x] Guard creation and manual handoff in `fleet/orbitfleet/web/fleet.js`. Preserve submitted readback. Update the Fleet guides.
- [x] Run `npm test`, Fleet Python discovery and `node fleet/tests/browser.cjs`. Integrate only reviewed changes.
- [x] Bound refresh GETs to one polling interval and reject missing plan or checklist targets, with tests for delayed timers, retry and mismatched replies.

### Compatibility checks

- [x] Document guest identity in both READMEs and the release notes. Exercise QEMU and LXC fixtures for the PVE 9.2.x fallback and PVE 9.3+ checked destinations through the built mobile entry point in Chromium and WebKit. Block every write.

## Verification

Run CI-equivalent suites, compare two clean builds and archives, check the exact predecessor and packaged rollback, and independently review the branch against PR #7.
