# Roadmap

Working voyage roadmap for `Dunker007/cruise-tracker` (27 Nov–6 Dec 2026). Build the day that is live and the immediate rollover ahead; leave later ports quiet until their morning arrives.

## Done (as of Close of 28 Nov 2026)

- **Live public site**: https://cruise.dlxstudios.ai on Netlify (`cruise-tracker-565`, publishing `docs/` from `main` with Let’s Encrypt TLS).
- **Autonomous dual-safe 15-minute collection**: Both `LuxRig` (`DLX-CruiseTracker-Collector`) and `.github/workflows/collector.yml` (`--if-stale 11` + `hydrate_from_published()`) keep `docs/data/voyage-data.json` and `docs/cam/` fresh 24/7 through 7 Dec 2026 with zero overlap and zero lost history.
- **Hero & responsive layout**: Fixed 45% Map | Legend Rail | Live Bridge Bow Cam (`● LIVE BOW CAM` defaulting to `./cam/latest.jpg`, top-safe timestamp framing, and `● LIVE` snap-back scrubber); verified `0px` horizontal overflow across `16:9` desktop, Galaxy Fold `4:3` landscape, and Fold Cover `10:16`.
- **Heather & Dan 2×2 quad & interactive voyage**: `Today | Tonight` over `Tomorrow | Happening Now` (freshness-filtered & source-trimmed), interactive 10-Day Voyage cards, interactive `Voyage Path` weather table, collapsible `Ocean Buoys, Tides & Undersea Sensors` drawer, and `@media print` Keepsake Logbook (`TRIP HIGHLIGHTS`).
- **Device-local Trip Pics**: Full-screen keyboard/touch Lightbox (`PicLightbox`) + personal gold camera pins & thumbnail popups on `TacticalMap` from EXIF GPS (100% browser IndexedDB, zero upload).
- **Midnight PST rollover & boarding readiness**: Phase-aware `"You are here"` marker, `resolveActiveDay()` (`UTC - 8h` stale-snapshot fallback), `embarkState()` live AIS berth verification vs. 07:00 schedule, and automatic Camera Wall lead switch to `Vincent Thomas Bridge West Tower` on Day 3 & Day 10.
- **AI-agent onboarding & reusable process**: `AGENTS.md`, `.cursor/rules/crash-building.mdc`, and portable `skills/crash-building/SKILL.md`.

## Tonight → Sunday 29 Nov (Day 3 — Boarding & 4:00 PM Sail-Away)

At midnight Pacific (`08:00 UTC`), the live day becomes **World Cruise Center, San Pedro** (`nearby.js` switches to the one-line boarding note with no port walk). Ship arrives ~07:00 PST; sail-away is 16:00 PST in daylight (sunset 16:44 PST).

Quick check-ins if opening a session on Sunday:
- Morning: Verify live AIS docking at Berths 91–93 (`embarkState`) and San Pedro harbor camera feeds (`Vincent Thomas Bridge West Tower`, `SR-47`, `I-110`, `Port of LA` livestream).
- 16:00 PST Sail-Away: Confirm `"You are here"` transitions cleanly onto the live **Norwegian Encore** AIS marker once she clears the berth and enters the main channel.
- *Optional if provided by Chris*: If Heather & Dan share their stateroom/deck number, add port vs. starboard channel/harbor orientation for sail-away and Cabo anchorage.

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
