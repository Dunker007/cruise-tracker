# Cruise tracker — read this first

This is the entry note for any agent opening `Dunker007/cruise-tracker`. The page follows Heather and Dan on the Norwegian Encore, 27 Nov–6 Dec 2026. The live site is already public.

## Where things stand

- Live site: https://cruise.dlxstudios.ai
- Netlify project: `cruise-tracker-565` (site id `762d6562-3cf2-4aaa-a72b-9c8f39a9aea9`, team `dlxstudios`)
- Admin: https://app.netlify.com/projects/cruise-tracker-565
- Also served at https://cruise-tracker-565.netlify.app
- GitHub Pages still builds from `main` at https://dunker007.github.io/cruise-tracker/ — that is not the custom domain
- Local preview: http://127.0.0.1:5178 only. Never bind `0.0.0.0`
- Repo on this machine: `C:\Repos\Cruise Tracker\cruise-tracker`
- Remote: https://github.com/Dunker007/cruise-tracker

`CURSOR_HANDOFF.md` is an older note. Its domain recipe (CNAME to `dunker007.github.io`) and its `git add -A` deploy recipe are wrong. Use this file, `ROADMAP.md`, and `SESSION-2026-11-28.md`.

## What the page is

A dark, live voyage page. Today and tomorrow are the story. The itinerary is context, not a plan for their day. They choose what they do.

The header is `CRUISE.DLXSTUDIOS.AI`, then **Heather & Dan**, then:

> H&D's live and projected stats, for the port stop and the day they choose.

Do not put `// HEATHER & DAN` back on the kicker. Do not put military wording back on the page: no “mission”, “T-minus”, “local intel”, “auto-triaged”, or “telemetry” in titles. Do not put the word “swarm” in any user-facing sentence. Internal file and class names may still say swarm. Do not search for or store Heather and Dan’s last names.

## How a day is chosen

The active day is computed in `America/Los_Angeles`. UTC already being the next date does not flip the page. Saturday night Pacific stays on the Hermosa hotel until Sunday morning Pacific.

Clocks: Los Angeles, Hermosa, and San Pedro are `America/Los_Angeles`. Cabo and Mazatlán are `America/Phoenix`. Puerto Vallarta is `America/Mexico_City`. Sea days keep the previous port’s zone. Home is `America/Chicago`.

## Ship

Norwegian Encore. IMO `9751511`. MMSI `311000879`. Call sign `C6EF4`.

- Sat 28 Nov: Holiday Inn Express, 125 PCH, Hermosa Beach. `33.8553, -118.3907`.
- Sun 29 Nov: World Cruise Center, San Pedro. `33.7490, -118.2775`. Ship arrives 07:00 Pacific, sails 16:00 Pacific.
- Tue 1 Dec: Cabo tender. Wed 2 Dec: Mazatlán. Thu 3 Dec: Puerto Vallarta. Sun 6 Dec: off the ship in the morning.

Port notes live in `web/src/nearby.js` and only show when that date is the live day. They are choices, not a schedule. Do not invent showtimes.

## Layout that is live

Widescreen hero: the map is a fixed 45% column, the legend is a fixed rail between the map and the bow cam, and the cam takes the rest. RainViewer radar stays at `maxNativeZoom: 7`. Esri Ocean stays at `maxNativeZoom: 10`.

Under the hero, the 10-Day Voyage block sits directly above the Heather & Dan group. On a wide screen that group is a quad, clockwise from the upper left in reading order:

1. Today
2. Tonight
3. Tomorrow
4. Happening Now

Top row is Today then Tonight. Bottom row is Tomorrow then Happening Now. On a narrow screen they stack in that same order: Today, Tonight, Tomorrow, Happening Now.

The yellow hotel dot says **You are here**, with `* estimated location based on itinerary` underneath. The offshore quake cluster has a red ring labeled **Quake zone** and the count of USGS events inside it since 27 Nov, magnitude 1.5 and up. The **Quakes** button counts the whole voyage corridor, which is a larger number than the ring.

Expired NWS alerts are hidden. An alert with an `expires` time in the past is dropped from the banner, from Today’s sights, and from the hazard list.

## Deploy

Netlify publishes the `docs/` folder. There is no build command. `netlify.toml` sets `skip_processing = true`. A push to `main` updates both Netlify and GitHub Pages.

GitHub Pages and Netlify do not run Vite. Hashed files in `docs/assets/` must stay committed. Do not gitignore them.

To change the page:

1. Edit `web/src`. Check it at http://127.0.0.1:5178.
2. From `web/`, run `npm run build`.
3. Copy `web/dist/index.html` and the new hashed CSS and JS into `docs/` and `docs/assets/`.
4. Delete the previous `docs/assets/index-*` hashes that the new `index.html` no longer names.
5. Do not copy `web/dist/data` or `web/dist/cam` over `docs/`. That would freeze the live feed.
6. Commit only the UI files and those docs assets. Push `main`.

The collector is separate. `python collector/collect.py` refreshes local data. `python collector/collect.py --publish` copies `docs/data/voyage-data.json` and `docs/cam`, commits only those paths, and pushes `main`. The scheduled task `DLX-CruiseTracker-Collector` does that every 15 minutes through 7 Dec 2026. Do not start a second collector.

## Do not commit

- `data/voyage.db`
- `data/quakes_archive.json`
- `data/cam_archive/`
- `.cursor/`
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

- `web/src/App.jsx` — page order and header
- `web/src/components/BubbleBoard.jsx` — Today, Tonight, Tomorrow
- `web/src/styles.css` — `.story-grid` areas `today tonight` / `tomorrow news`
- `web/src/components/TacticalMap.jsx` — map, quake-zone ring, hotel label
- `web/src/quake.js` — `quakeZone()`, USGS merge
- `web/src/nearby.js` — date-keyed port and walk notes
- `web/src/hourBand.js` — the sentence under the header
- `collector/collect.py` — live feeds and `--publish`
- `netlify.toml` — publish `docs`, no build

## When you are done with a visible change

Verify it in the browser at 127.0.0.1:5178, then build and publish as above so https://cruise.dlxstudios.ai matches. The people reading the page are not looking at the dev server.
