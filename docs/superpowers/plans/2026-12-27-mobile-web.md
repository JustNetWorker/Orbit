# Orbit Mobile Web Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide an actual stock-mobile-compatible signed-in-cookie read-only shell without weakening desktop controls.

**Architecture:** Compile mobile script/CSS into existing wrapper. Route mobile before iframe source initialization; validate/read/render directly via a strict bounded same-origin adapter. Keep all data in volatile memory and clear on expiry, hidden, failure, and refresh. Explicit native fallback is always available.

**Tech Stack:** vanilla JS/CSS, Python deterministic compiler, Playwright offline fixture intercepts.

**Spec:** `docs/superpowers/specs/2026-12-27-mobile-web.md`

## Global Constraints
- Exact installed HTTPS top-level path only; no external assets, no writes, no token/cookie inspection.
- Direct PVE cookie-scoped GET responses are observations, not identity proof. No controls granting mutation or native auth changes.
- Desktop `panel.js`/`desk.html` unchanged.
- Explicit no-live-device claim; separate next beta, no publish/deploy.

## Review Focus
- Mobile without any Proxmox globals still loads; explicit desktop override leaves existing iframe.
- 401/403/invalid/missing metrics clear prior guest data; never render made-up zero.
- Late old response after refresh/hidden/tab switch cannot appear.
- Node naming and duplicate VM IDs cannot influence arbitrary request paths or ambiguous rows.
- 320px viewport, giant malicious-looking names, task archive limits, keyboard/touch targets.

### Task 1: True mobile route and bounded reads
**Files:** create `src/mobile.js`, `src/mobile.css`, `tests/mobile-stock-browser.cjs`; modify `src/wrapper.html`, `build.py`, package browser test command.

- [ ] Add failing offline test: stock mobile fixture lacks globals; at 390 touch viewport, visible mobile nav, only inventory GET, native link, no desktop iframe; denial/invalid responses purge; guest details and tasks bounded, missing `—`, late request ignored; 320px no overflow.
- [ ] Run test to verify RED: `CHROMIUM_EXECUTABLE=/usr/bin/chromium node tests/mobile-stock-browser.cjs` must fail when shell absent.
- [ ] Implement `OrbitMobile.shouldOpen(window)` and `OrbitMobile.mount({language, switcher})` in mobile.js, internal data validator and route allowlist. Mobile UI renders textContent only. Add compiled CSS/script markers and branch before setting iframe src. Mobile read only native same-origin GET; no synthetic credentials or native mutations.
- [ ] Run focused test again and all JS/Python/browser regressions. Confirm clean build reproducibility and exact unchanged desktop panel/desk files.
- [ ] Commit isolated branch and report. Do not publish/deploy.
