# Public beta verification

- Self-contained, deterministic Python build. Nested script encoding and placeholder uniqueness tested.
- Browser-only preferences. No external API, analytics, platform messaging bridge or remote code loader.
- Native API/guest identity checks remain enabled. Driver Center never requests a console or a write endpoint. Missing driver information is exposed as unavailable, not inferred.
- Tests use synthetic users, guests, PCI devices and content. Chromium covers the native login guard, 390/1280 layout, palette import/export and storage, kernel/PCI rendering, native history, settings persistence through reload, and logout. It rejects every real network origin, WebSocket and mutating request during those scenarios.
- Installer tests under a temporary filesystem: no overwrite, refusal of symlinks and modified files, non-destructive uninstall, missing destination refusal.
- No live node, GPU, shell, driver or guest was modified for verification. Native console sessions, guest power actions, mixed clusters and PVE version compatibility still require local staging; no smoke test proves real-host safety or access.
- The maintainer selected the MIT license for Orbit’s own code. Lucide and Feather notices are preserved.
