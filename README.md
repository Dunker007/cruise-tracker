# Cruise tracker — read this first

This is the entry note for any agent opening `Dunker007/cruise-tracker` (alongside the quick-start checklist in `AGENTS.md`). The page follows Heather and Dan on the Norwegian Encore, 27 Nov–6 Dec 2026. The live site is already public.

The way of working is `.cursor/rules/crash-building.mdc` (mirrored as a portable skill in `skills/crash-building/SKILL.md`). That rule is the general one-off process. This file is the voyage.

## Stop

If the command you are about to run is one of these, do not run it.

- `git add -A` or `git add .`
- `cp -r web/dist docs` or any copy of `web/dist/data` or `web/dist/cam` onto `docs/`
- Deleting a file in `docs/assets/` that `docs/index.html` still references
- Creating `docs/CNAME`, or pointing DNS for `cruise` at `dunker007.github.io`
- `netlify init`, or creating any new Netlify site
- A Vite server on `0.0.0.0`
- Deleting `data/voyage.db`, `data/quakes_archive.json`, or `data/cam_archive/`
- Hand-editing `voyage-data.json`
- Starting a second collector
- Choosing “today” from this PC’s clock. This PC is Central. The collector picks the day.

The old copy-paste deploy has been removed from `CURSOR_HANDOFF.md`. If it reappears, do not run it. Use this file.

## Where things stand

- Live site: https://cruise.dlxstudios.ai
- Netlify project: `cruise-tracker-565` (site id `762d6562-3cf2-4aaa-a72b-9c8f39a9aea9`, team `dlxstudios`)
- Admin: https://app.netlify.com/projects/cruise-tracker-565
- Also served at https://cruise-tracker-565.netlify.app
- GitHub Pages serves the same `docs/` folder at https://dunker007.github.io/cruise-tracker/ — that is not the custom domain, and it does not build the app
- Local preview: http://127.0.0.1:5178 only. Never bind `0.0.0.0`
- Repo on this machine: `C:\Repos\Cruise Tracker\cruise-tracker`
- Remote: https://github.com/Dunker007/cruise-tracker

`CURSOR_HANDOFF.md` is an older note. Sections 5 and 8 of that file now point here. If they ever contain a copy command or a DNS change again, do not run them. Use this file, `ROADMAP.md`, and `SESSION-2026-11-28.md`.

## What the page is

A dark, live voyage page. Today and tomorrow are the story. The itinerary is context, not a plan for their day. They choose what they do.

The header is `CRUISE.DLXSTUDIOS.AI`, then **Heather & Dan**, then:

> H&D's live and projected stats, for the port stop and the day they choose.

Do not put `// HEATHER & DAN` back on the kicker. Do not put military wording back on the page: no “mission”, “T-minus”, “local intel”, “auto-triaged”, or “telemetry” in titles. Do not put the word “swarm” in any user-facing sentence. Internal file and class names may still say swarm. Do not search for or store Heather and Dan’s last names.

## How a day is chosen

The collector picks the day, in `collector/collect.py` `get_active_day`. It subtracts 8 hours from UTC and matches that date to the itinerary. The page displays `data.trip.active_day`, with `resolveActiveDay` in `web/src/hourBand.js` applying that exact same `UTC - 8h` date check only if a snapshot lags past midnight Pacific. November and December 2026 are Pacific Standard Time, so UTC-8 matches Los Angeles. Do not “fix” this with the browser timezone or with `America/Chicago`.

Clocks shown on the page: Los Angeles, Hermosa, and San Pedro are `America/Los_Angeles`. Cabo and Mazatlán are `America/Phoenix`. Puerto Vallarta is `America/Mexico_City`. Sea days keep the previous port’s zone. Home is `America/Chicago`.

## Ship

Norwegian Encore. IMO `9751511`. MMSI `311000879`. Call sign `C6EF4`.

- Sat 28 Nov: Holiday Inn Express, 125 PCH, Hermosa Beach. `33.8553, -118.3907`.
- Sun 29 Nov: World Cruise Center, San Pedro. `33.7490, -118.2775`. Ship arrives 07:00 Pacific, sails 16:00 Pacific.
- Tue 1 Dec: Cabo tender. Wed 2 Dec: Mazatlán. Thu 3 Dec: Puerto Vallarta. Sun 6 Dec: off the ship in the morning.

Port notes live in `web/src/nearby.js` and only show when that date is the live day. They are choices, not a schedule. Do not invent showtimes.

## Layout that is live

Widescreen hero: the map is a fixed 45% column, the legend is a fixed rail between the map and the bow cam, and the cam takes the rest. The bow cam opens on `./cam/latest.jpg` (`● LIVE BOW CAM` with top-aligned NCL timestamp framing) and includes a `● LIVE` snap-back button beside the timelapse scrubber. RainViewer radar stays at `maxNativeZoom: 7`. Esri Ocean stays at `maxNativeZoom: 10`.

Under the hero, the 10-Day Voyage block sits directly above the Heather & Dan group (clicking any day card flies the map and selects its port forecast). The quad is CSS grid areas, not source order. Wide layout:

```
lead      lead
today     tonight
tomorrow  news
```

That is Today then Tonight on top, Tomorrow then Happening Now below. Below 1180px the same areas stack: lead, Today, Tonight, Tomorrow, Happening Now. A later fold rule (780–1180px, landscape tablet) puts the quad back. Change both rules together or the columns will fight.

The yellow dot says **You are here** (Hermosa hotel on Days 1–2, World Cruise Center on Day 3 pre-sail and Day 10, and the live **Norwegian Encore** AIS marker once underway on Days 3–9), with its source subtitle underneath. Photos added via **TRIP PICS** stay 100% local in browser IndexedDB (`dlx-trip-pics`), open in a full-screen Lightbox, and plot gold camera pins on the map when EXIF GPS is present. The red ring is `quakeZone()` in `web/src/quake.js`: every loaded quake within 20 km of the hotel, circle fitted around those points plus 0.7 km. The USGS local feed is magnitude 1.5 and up since 27 Nov, so that is what the count means after a live merge. Do not hardcode the count. The **Quakes** button is `total_corridor`, the whole voyage list, and it will be a larger number than the ring. `Quakes by day` buckets events by Pacific (`UTC - 8h`) date.

Expired NWS alerts are hidden. An alert with an `expires` time in the past is dropped from the banner, from Today’s sights, and from the hazard list. Raw NOAA Buoy, DART Undersea, and CO-OPS/PTWC tables live inside the collapsible `Ocean Buoys, Tides & Undersea Sensors` drawer behind live summary pills.

## Deploy

Netlify publishes the `docs/` folder as static files. There is no build command. `netlify.toml` sets `skip_processing = true`. A push to `main` updates Netlify and also the GitHub Pages copy of the same `docs/` folder. Neither host runs Vite. Hashed files in `docs/assets/` must stay committed. Do not gitignore them.

Two copies of the voyage file exist on purpose:

- `web/public/data/voyage-data.json` and `web/public/cam/` are what http://127.0.0.1:5178 reads.
- `docs/data/voyage-data.json` and `docs/cam/` are what https://cruise.dlxstudios.ai reads.

The collector writes the public copy first. `--publish` then rebases onto `origin/main`, copies into `docs/`, and commits only `docs/data/voyage-data.json` and `docs/cam`. If you edit one copy and not the other, local and live will disagree. Do not leave unrelated files staged while the collector runs.

To change the page:

1. Edit `web/src`. Check it at http://127.0.0.1:5178 across `16:9` desktop and Galaxy Fold (`4:3` & `10:16`).
2. Run `npm run build` in `web/`.
3. Run `git pull --rebase --autostash origin main` so any intermediate collector commits stay intact.
4. Copy only `web/dist/index.html` to `docs/index.html`.
5. Copy only the new `web/dist/assets/index-*` CSS and JS into `docs/assets/`.
6. Delete an old `docs/assets/index-*` file only after `docs/index.html` no longer names it. If the CSS hash did not change, leave that CSS file in place.
7. Commit the changed files under `web/src`, `docs/index.html`, and those asset files by name. Push `main`.

`.github/workflows/collector.yml` runs `collect.py --publish --if-stale 11` in GitHub Actions every 15 minutes through 7 Dec 2026 (hydrating prior history from `docs/` via `hydrate_from_published`, and skipping if `LuxRig`’s `DLX-CruiseTracker-Collector` already published within 11 minutes). Do not start extra collector loops. The repo on `LuxRig` is `C:\Repos\Cruise Tracker\cruise-tracker`, not `C:\Repos\cruise-tracker`.

## Do not commit

- `data/voyage.db`
- `data/quakes_archive.json`
- `data/cam_archive/`
- `.cursor/` except `.cursor/rules/crash-building.mdc`, which is the process and belongs on `main`
- `.agents/`
- `web/dist/` (gitignored)

Do not `git add -A`. Do not delete the database, the quake archive, or the camera archive.

## Do not touch

- Do not create a second Netlify site. Do not run `netlify init` from `C:\Users\dunke`.
- Do not point `cruise.dlxstudios.ai` at GitHub Pages. The certificate is Let’s Encrypt for `cruise.dlxstudios.ai` only. The CNAME is `cruise` → `cruise-tracker-565.netlify.app` at Spaceship (`launch1.spaceship.net`, `launch2.spaceship.net`).
- Other Netlify sites on the account (`mn-fraud-trial`, `lux-desk`, `dlx-os-v5`, `dlxai`) are unrelated.
- PowerShell strips quotes. Do not pass JSON to the Netlify CLI on the command line. Write a small script and call the CLI with `spawnSync` and `shell: false` if a Netlify API call is required.
- Do not read `C:\Users\dunke\AppData\Roaming\netlify\Config\config.json`. The token is already in the OS keychain.

## Code map

- `AGENTS.md` — concise onboarding & safety checklist for any AI co-lead
- `.cursor/rules/crash-building.mdc` & `skills/crash-building/SKILL.md` — general crash-building rule & skill
- `web/src/App.jsx` — page order, header, live bow cam & timelapse controls, interactive voyage & forecast tables, collapsible sensor drawer
- `web/src/components/BubbleBoard.jsx` — Today, Tonight, Tomorrow (`resolveActiveDay` + `embarkState`)
- `web/src/styles.css` — `.story-grid` areas, `16:9` & Galaxy Fold (`4:3`, `3:4`, `10:16`) responsive stages, `@media print` logbook
- `web/src/components/TacticalMap.jsx` — Leaflet map, quake-zone ring, phase-aware `"You are here"`, `embark` framing, local GPS Trip Pic pins
- `web/src/components/TripPics.jsx` & `web/src/photoMeta.js` — device-local IndexedDB photos, EXIF time/GPS reader, full-screen Lightbox
- `web/src/components/SwarmBoard.jsx` & `web/src/components/TelemetryCharts.jsx` — offshore quake pulse & SVG trend sparklines
- `web/src/quake.js` — `quakeZone()`, USGS merge, Pacific-date (`UTC - 8h`) daily histogram
- `web/src/nearby.js` — date-keyed port and walk notes
- `web/src/hourBand.js` — header hour line, `resolveActiveDay()`, `embarkState()`, `youAreHereState()`
- `collector/collect.py` & `.github/workflows/collector.yml` — live feeds, history hydration, `--if-stale`, and `--publish`
- `netlify.toml` — publish `docs`, no build

## When you are done with a visible change

Verify it in the browser at 127.0.0.1:5178, then build and publish as above so https://cruise.dlxstudios.ai matches. The people reading the page are not looking at the dev server.
