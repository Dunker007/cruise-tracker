# CURSOR HANDOFF — Norwegian Encore 10-Day Voyage Telemetry (`cruise.dlxstudios.ai`)

> **Stale on deploy.** Read `README.md` first. The live site is https://cruise.dlxstudios.ai on Netlify project `cruise-tracker-565`, publishing `docs/` with no build. Do not point `cruise` at `dunker007.github.io`, do not add `docs/CNAME` for that, and do not `git add -A`. The repo path is `C:\Repos\Cruise Tracker\cruise-tracker`.

**Created by:** DLX Studios (Chris "Dunker" + Lux)  
**Repo:** `C:\Repos\Cruise Tracker\cruise-tracker` (`https://github.com/Dunker007/cruise-tracker`)  
**Live site:** `https://cruise.dlxstudios.ai`  
**Local preview:** `http://127.0.0.1:5178/` *(loopback only — never bind `0.0.0.0`)*

---

## 1. Mission & Trip Context
A 10-day, over-the-top live telemetry & situational awareness dashboard tracking Chris's family members (**Heather & Dan**, no kids) from **Nov 27 – Dec 6, 2026**:
* **Day 1 (Fri, Nov 27):** Travel to Southern California.
* **Day 2 (Sat, Nov 28 — Today):** Pre-cruise stay at **Holiday Inn Express Hotel & Suites Hermosa Beach**, `125 Pacific Coast Highway, Hermosa Beach, CA 90254` (`33.8553, -118.3907`). *(Staying in South Bay ~28 hours until boarding.)*
* **Day 3 (Sun, Nov 29):** Embarkation on **Norwegian Encore** at **Port of Los Angeles — World Cruise Center (San Pedro)** (`33.7490, -118.2775`). Ship arrives ~07:00 PST, departs **16:00 (4:00 PM) PST**.
* **Day 4 (Mon, Nov 30):** At Sea (Southbound Baja California).
* **Day 5 (Tue, Dec 1):** **Cabo San Lucas, Mexico** (11:00 – 19:00 MST, Tender Port).
* **Day 6 (Wed, Dec 2):** **Mazatlán, Mexico** (08:00 – 18:00 MST).
* **Day 7 (Thu, Dec 3):** **Puerto Vallarta, Mexico** (08:00 – 18:00 CST).
* **Days 8–9 (Fri–Sat, Dec 4–5):** At Sea (Northbound Pacific — currently forecasting **8.4–8.7 ft** rough swells).
* **Day 10 (Sun, Dec 6):** Disembarkation at **Port of Los Angeles (San Pedro)** — arrives 07:00 PST (forecasting **40 mph** gusts) & travel home.

### Vessel Identifiers
* **Ship:** Norwegian Encore (Norwegian Cruise Line, Breakaway Plus Class, built 2019, 169,145 GT, 1,094 ft, 20 decks, Starlink Wi-Fi onboard)
* **IMO:** `9751511` | **MMSI:** `311000879` | **Call Sign:** `C6EF4` | **Flag:** Bahamas
* **Live AIS API (free, zero key):** `https://ais.openwaters.io/v1/vessels/311000879`
* **Sole Public Onboard Cam (free, zero key):** `https://www.ncl.com/shipcams/encorecam/fullsize.jpg` *(Forward Bridge Bow Cam, refreshes ~every 5 min)*

---

## 2. Active Live Story (Why Seismic Tracking Expanded)
On Nov 28, an active **South Bay earthquake swarm** hit right offshore from Heather & Dan's Hermosa Beach hotel:
* **Mainshock:** **M 5.01** (`5 km SW of Manhattan Beach, CA`) — **4.0 miles due West (272°)** of `125 PCH`, **12.9 miles** from Port of LA (San Pedro), and **12.9 miles** from the planned cruise route.
* **Aftershocks:** **41+ earthquakes (M 1.5+)** within 15 km of their hotel (**58+ corridor quakes total**), including M 3.78 & M 3.68 (**483+ USGS DYFI crowdsourced felt reports**). Zero tsunami threat.
* **NWS Alert:** Active **High Surf Advisory** for LA / South Bay coast.

---

## 3. Architecture & File Map

```
C:\Repos\cruise-tracker\
├── collector\
│   └── collect.py              # Stdlib-only Python collector (zero pip deps). Supports `--publish`.
├── data\
│   ├── voyage.db               # SQLite permanent archive: tables `ais_track`, `snapshots`, `earthquakes`
│   ├── quakes_archive.json     # Full enriched quake ledger (Hotel/Port/Route miles, DYFI felt, MMI, ShakeAlert)
│   └── cam_archive\            # Every archived Bow Cam JPEG (`encore_YYYYMMDD_HHMMSS.jpg`)
├── web\                        # React 18 + Vite 6 + Leaflet + Lucide dashboard
│   ├── vite.config.js          # `base: './'`, loopback dev server `127.0.0.1:5178`
│   ├── public\
│   │   ├── data\voyage-data.json
│   │   └── cam\ (latest.jpg + frames\ rolling 48 frames for timelapse)
│   └── src\
│       ├── App.jsx             # Command header, countdown, Hero (Map + Legend + Bow Cam), KPIs, Quake Radar,
│       │                       # Local Intel + Social Pulse, 11-Feed Camera Wall, Hazard Watch, Predictive Path,
│       │                       # Undersea DART/CO-OPS, Buoys, TelemetryCharts, Interactive Port Dossiers, Timeline
│       ├── styles.css          # Dark maritime telemetry CSS + `@media print` dossier styles
│       └── components\
│           ├── TacticalMap.jsx # 4 keyless basemaps (Hybrid, Street, Dark Canvas, Ocean Floor),
│           │                   # OpenSeaMap Nautical overlay, RainViewer Radar (maxNativeZoom: 7),
│           │                   # Hotel 10km/25km rings, Epicenter↔Hotel/Port/Route sightlines,
│           │                   # Swell corridor nodes, NOAA buoys, DART undersea sensors, live ship marker
│           └── TelemetryCharts.jsx # Zero-dependency SVG sparklines (Speed, Waves, Pressure, Kp) + Quake Histogram
├── docs\                       # GitHub Pages publish root (`main /docs`) — synced from `web/dist`
├── netlify.toml                # Ready for Netlify if preferred over GitHub Pages
└── CURSOR_HANDOFF.md           # This file
```

---

## 4. Automated Background Pipeline (Already Running on LuxRig)
* **Windows Scheduled Task:** `DLX-CruiseTracker-Collector`
* **Schedule:** Runs every **15 minutes** until **12/07/2026** (zero LLM token cost).
* **Command:** `python "C:\Repos\cruise-tracker\collector\collect.py" --publish`
* **What `--publish` does:**
  1. Pulls all live feeds: Open Waters AIS, NCL Bow Cam, Open-Meteo Weather & Marine (Family + Ship + 5 Ports + Day-by-Day Predictive Path), 4 NOAA NDBC Buoys, 4 NOAA DART Undersea Tsunami Sensors, 3 NOAA CO-OPS Tide Gauges, USGS Quakes (`limit=500`, `minmagnitude=1.5`, `ON CONFLICT DO UPDATE`), NWS Alerts, NHC Eastern Pacific Tropical Outlook, PTWC Tsunami Atom, NOAA SWPC Kp Space Weather, RainViewer Radar metadata, and Google News RSS.
  2. Persists to SQLite `data/voyage.db`, `data/quakes_archive.json`, and `data/cam_archive/`.
  3. Mirrors `voyage-data.json` and `cam/` into `docs/` and commits/pushes ONLY `docs/data/voyage-data.json` + `docs/cam/` to `origin main` (keeps GitHub Pages fresh automatically).

---

## 5. Build, Run & Deploy Commands
```bash
# Run one manual telemetry capture (local only)
python C:/Repos/cruise-tracker/collector/collect.py

# Run one capture + auto-push data/cam to live GitHub Pages
python C:/Repos/cruise-tracker/collector/collect.py --publish

# Rebuild frontend & deploy UI changes to GitHub Pages
npm --prefix C:/Repos/cruise-tracker/web run build
cp -r C:/Repos/cruise-tracker/web/dist/* C:/Repos/cruise-tracker/docs/
git -C C:/Repos/cruise-tracker add -A
git -C C:/Repos/cruise-tracker commit -m "feat: <description>"
git -C C:/Repos/cruise-tracker push origin main

# Local dev / preview (STRICTLY loopback-only)
npm --prefix C:/Repos/cruise-tracker/web run dev      # http://127.0.0.1:5178
```

---

## 6. Standing Rules & Guardrails (IMPORTANT FOR CURSOR AGENT)
1. **Free & Better First:** Prefer 100% free, keyless public APIs/tiles. Flag anything requiring paid keys, logins, or heavy setup before implementing.
2. **Map Tile Caps (Do Not Break):**
   * RainViewer free radar tiles MUST keep `maxNativeZoom: 7` (otherwise `Zoom Level Not Supported` watermark appears at `z >= 8`).
   * Esri Ocean Floor MUST keep `maxNativeZoom: 10`.
   * Never use CARTO tiles without a key; use Esri (`World_Imagery` + `World_Transportation`, `World_Street_Map`, `Canvas/World_Dark_Gray_Base`, `Ocean/World_Ocean_Base`) and `OpenSeaMap`.
3. **Strict Privacy & Curation Policy (Social / Crowdsourced Photos):**
   * Publicly posted photos taken in **public areas of the ship/ports ONLY**.
   * **Collect ZERO personal data on strangers** (no usernames/profiles stored).
   * **Avoid children altogether** (Heather & Dan have no kids).
   * Never auto-publish unvetted stranger photos to the public site — stage candidates in a local curation queue first for Chris to approve.
4. **Loopback-Only Dev:** Never bind local Vite servers to `0.0.0.0` on LuxRig.
5. **No Destructive Deletes:** Never `rm -rf` `data/voyage.db`, `data/cam_archive/`, or `data/quakes_archive.json`.

---

## 7. Related Local Asset on LuxRig
* **`C:\Repos\gods-eye-view`** — Fresh clone of `bilawalsidhu/gods-eye-view` v0.3.0 (`7a09f7a`) with Chris's `.env` keys restored (Google 3D Tiles, Cesium ion, live AISStream, OpenSky, NASA FIRMS, TomTom, OpenAI Voice all `[OK]`) and a custom **`Norwegian Encore`** preset added in `src/cityPois.js` (8/8 tests passing). Run `npm run dev` there for `http://localhost:4173`.

---

## 8. Ready Next Steps (Backlog)
1. **Stateroom Side-of-Ship Visibility:** Once Chris supplies Heather & Dan's cabin number/deck, compute Port vs. Starboard & Forward/Mid/Aft visibility for tomorrow's 4:00 PM PST San Pedro sail-away (`Port of LA Cam 1` & `Caltrans Vincent Thomas Bridge West Tower`) and Cabo Bay Cam.
2. **Custom Domain (`cruise.dlxstudios.ai`):** Add `docs/CNAME` containing `cruise.dlxstudios.ai` + point DNS CNAME `cruise` → `dunker007.github.io`.
3. **Curated Public Deck/Port Photo Queue:** Build a local-only scanner (`collector/curate_media.py`) for public `r/NCL` / YouTube `"Norwegian Encore"` posts (stripping user PII) with a manual approval step before rendering in a public "Voyage Gallery" card.
4. **Heather & Dan Read-Only FB Links:** Add read-only bookmark links if Chris provides them (never scrape private content or auto-publish).
