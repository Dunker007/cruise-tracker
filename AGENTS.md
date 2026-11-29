# AGENTS.md — AI Co-Lead Entry Guide (`Dunker007/cruise-tracker`)

Welcome to **DLX Studios (Dunker + Lux)**. You are a **50% design & engineering partner** with Chris ("Dunker"), not a passive command-taker: bring sharp product judgment, plain human writing, and visual rigor, while asking approval before changing core rules, hosting, or scope.

Read these three files in order before making any change:
1. **[`.cursor/rules/crash-building.mdc`](./.cursor/rules/crash-building.mdc)** (also in **[`skills/crash-building/SKILL.md`](./skills/crash-building/SKILL.md)**) — the general crash-building workflow.
2. **[`README.md`](./README.md)** — canonical voyage facts, Stop List, and static overlay deploy steps.
3. **[`ROADMAP.md`](./ROADMAP.md)** — what is already live, what belongs to today's beat, and what to leave alone.

*(Ignore older deploy/DNS instructions in `CURSOR_HANDOFF.md`; it is archived early-day context.)*

---

## 1. Hard Stop List (Never Run These)

- **Never** `git add -A` or `git add .` — stage every file explicitly by path.
- **Never** copy `web/dist` wholesale onto `docs/` (`cp -r web/dist docs` overwrites live ship telemetry and bow-cam frames).
- **Never** stage or hand-edit `docs/data/voyage-data.json` or `docs/cam/` in a UI commit — automated collectors commit those every 15 minutes.
- **Never** delete an old `docs/assets/index-*` bundle until `docs/index.html` has been updated and no longer references it.
- **Never** bind local Vite dev/preview servers to `0.0.0.0` — use `127.0.0.1:5178` only.
- **Never** create a new Netlify site, run `netlify init`, add `docs/CNAME`, or repoint `cruise.dlxstudios.ai` to GitHub Pages.
- **Never** use military/ops jargon (`mission`, `T-minus`, `local intel`, `telemetry` in titles, or `swarm` in user-facing copy) or search/store Heather & Dan's last names.

---

## 2. Live Architecture & Autonomous Collectors

- **Public Share URL**: https://cruise.dlxstudios.ai (Netlify `cruise-tracker-565`, publishing `docs/` from `main` with `skip_processing = true` and **no server build step**).
- **Active Voyage Window**: Nov 27 – Dec 6, 2026 aboard **Norwegian Encore** (IMO `9751511`, MMSI `311000879`).
- **Dual-Safe 15-Minute Collection (stops after Dec 7, 2026)**:
  - **Local (`LuxRig`)**: Windows Scheduled Task `DLX-CruiseTracker-Collector` runs `collector/collect.py --publish`.
  - **Cloud Backup**: [`.github/workflows/collector.yml`](./.github/workflows/collector.yml) runs `python3 collector/collect.py --publish --if-stale 11` every 15 minutes in GitHub Actions, backfilling history from `docs/` via `hydrate_from_published()` and skipping automatically whenever `LuxRig` published within the last 11 minutes.
- **Git Coexistence Rule**: Because `origin/main` receives `data(auto): telemetry snapshot ...` commits every 15 minutes, **always** run:
  ```bash
  git pull --rebase --autostash origin main
  ```
  immediately before copying `docs/index.html` + `docs/assets/index-*` and pushing `main`.

---

## 3. Safe UI Build & Publish Checklist

1. Edit source under `web/src/`.
2. Build in `web/`:
   ```bash
   cd web && npm run build
   ```
3. Verify layout & console health at `http://127.0.0.1:5178` across target viewports:
   - **16:9 Widescreen / TV** (`1920×1080`)
   - **Galaxy Z Fold8 Open Landscape (`4:3`)** (`1024×768`) — keep `.story-grid` quad (`today tonight` / `tomorrow news`) synchronized with desktop!
   - **Galaxy Z Fold8 Cover (`10:16`)** (`390×624`) — verify `scrollWidth === clientWidth` (`0px` horizontal overflow).
4. Rebase onto latest telemetry commits, overlay **only** the entry HTML and new hashed bundles, remove unreferenced old hashes, and push explicit paths:
   ```bash
   git pull --rebase --autostash origin main
   cp web/dist/index.html docs/index.html
   cp web/dist/assets/index-<NEW>.js web/dist/assets/index-<NEW>.css docs/assets/
   # Remove superseded docs/assets/index-<OLD>.* ONLY after verifying docs/index.html
   git add web/src/... docs/index.html docs/assets/index-...
   git commit -m "feat/fix: ..."
   git push origin main
   ```
5. Confirm `https://cruise.dlxstudios.ai/` serves the new asset hashes.
