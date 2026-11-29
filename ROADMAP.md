# Roadmap

Working voyage roadmap for `Dunker007/cruise-tracker` (27 Nov–6 Dec 2026). Build the day that is live and the immediate rollover ahead; leave later ports quiet until their morning arrives.

## Done (as of Morning of 29 Nov 2026)

- **Live public site**: https://cruise.dlxstudios.ai on Netlify (`cruise-tracker-565`, publishing `docs/` from `main` with Let’s Encrypt TLS).
- **Autonomous collection + browser self-heal**: `LuxRig` (`DLX-CruiseTracker-Collector`), `.github/workflows/collector.yml` (`--if-stale 11` + `hydrate_from_published()`), and automatic client-side live sync when a snapshot is > 20 min old (with `.fresh-pill` status) keep the site fresh 24/7 through 7 Dec 2026.
- **Inbound vs. Cruise split**: Pre-boarding ship positions and bow-cam frames before 3:00 PM PST Sun Nov 29 (`CRUISE_START_UTC = 2026-11-29T23:00:00Z`) are preserved in `history.inbound` and `cam_timelapse_inbound`, with all Day 1+ quakes and trend charts intact.
- **Full page + Glance & Sail-Away modes**: Default `Full page` load tuned for `LuxRig` wide monitors (`~2:1`), `16:9` TV, Fold `4:3` (synchronized 2×2 `.story-grid` quad), and Cover `10:16` (`0px` overflow), plus a 1-click zero-scroll `Glance` mode, `HeaderClocks` 1-second isolation, 51-waypoint navigable shipping route, `center 88%` bow-cam framing, and expanded `For the curious` drawer.
- **Wide-area public cameras (8)**: Embedded Port of LA Main Channel live video (`port-la-main`), `encore-bow`, `port-la-wilmington`, `catalina-avalon`, `cabo-arch`, `cabo-medano` (live YouTube), `mazatlan-beach`, and `puerto-vallarta` — all traffic cams removed.
- **Device-local Trip Pics**: Full-screen keyboard/touch Lightbox (`PicLightbox`) + personal gold camera pins & thumbnail popups on `TacticalMap` from EXIF GPS (100% browser IndexedDB, zero upload).
- **AI-agent onboarding & reusable process**: `AGENTS.md`, `.cursor/rules/crash-building.mdc`, and portable `skills/crash-building/SKILL.md`.

## Today → Sunday 29 Nov Afternoon (Day 3 — 3:00 PM All-Aboard & 4:00 PM Sail-Away)

Encore is moored alongside at World Cruise Center (`Berths 91–93`). NCL all-aboard is **15:00 PST**; scheduled sail-away is **16:00 PST** in daylight (sunset **16:44 PST**).
- **15:30–17:00 PST Sail-Away**: `sailAwayWindow()` and `embarkState()` automatically verify live AIS movement down the Main Channel past USS Iowa and the Vincent Thomas Bridge out through Angels Gate (`Heather & Dan` pin moves onto live **Norwegian Encore** AIS once underway).
- *Optional if provided by Chris*: Heather & Dan's exact NCL arrival slot or cabin side (port vs. starboard).

## Mon 30 Nov, Fri 4 Dec, Sat 5 Dec — Sea Days

Nothing ashore. The sight is the ship, the water, and the bow cam. Do not invent port walks. On Days 8–9 northbound, watch the forecasted rougher Pacific swells (~8+ ft) against live NOAA/Open-Meteo readings.

## Tue 1 Dec (Cabo), Wed 2 Dec (Mazatlán), Thu 3 Dec (Puerto Vallarta)

Date-gated notes in `web/src/nearby.js` appear automatically on each port's morning (`America/Phoenix` MST for Cabo & Mazatlán, `America/Mexico_City` CST for Puerto Vallarta):
- **1 Dec Cabo (11:00–19:00 MST, tender)**: Camera Wall auto-opens `cabo-medano` (Playa El Médano & El Arco live view). Check posted tender hours; keep desert/camel/whale-watch trips off (whale season starts mid-December).
- **2 Dec Mazatlán (08:00–18:00 MST)** & **3 Dec Puerto Vallarta (08:00–18:00 CST)**: Confirm posted alongside hours match `nearby.js`; keep outing notes concise and choices-only.

## Sun 6 Dec — Disembarkation (San Pedro)

Morning arrival at World Cruise Center (`07:00 PST`), `"You are here"` returns to San Pedro, and the story is the ride home (watch forecasted SoCal winds/LAX travel weather).

## Leave Alone Unless Asked

- Guessing a cabin number or building stateroom tools without one.
- Scraping or auto-publishing strangers' social photos (Trip Pics stay local to each phone's browser).
- Any second Netlify project, external database, login wall, or paid API key.

## After 7 Dec 2026

Both `DLX-CruiseTracker-Collector` and `.github/workflows/collector.yml` stop automatically after 7 Dec 2026, leaving https://cruise.dlxstudios.ai standing as a clean static record of the 10-day voyage.
