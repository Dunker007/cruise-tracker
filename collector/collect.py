#!/usr/bin/env python3
"""
Norwegian Encore 10-Day Voyage Telemetry Collector
Captures live AIS, Bridge Cam, Weather, Marine/Sea State, NOAA Buoys,
USGS Earthquakes, NWS Alerts, and "Happening Now" local feeds into SQLite
and exports web/public/data/voyage-data.json for the dashboard.
"""

import datetime
import hashlib
import json
import math
import os
import shutil
import sqlite3
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
DB_PATH = DATA_DIR / "voyage.db"
WEB_PUBLIC = ROOT / "web" / "public"
OUT_JSON = WEB_PUBLIC / "data" / "voyage-data.json"
CAM_DIR = DATA_DIR / "cam_archive"
WEB_CAM_LATEST = WEB_PUBLIC / "cam" / "latest.jpg"
WEB_CAM_FRAMES = WEB_PUBLIC / "cam" / "frames"
LOCK_PATH = DATA_DIR / "collector.lock"
SAIL_AWAY_DONE_PATH = DATA_DIR / "sail_away_done.json"
SUBPROC_FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)

# Her cruise track begins at NCL all-aboard: guests must be onboard 1 hour before the 16:00 PST
# departure (ncl.com/faq/boarding-times), i.e. Sun 29 Nov 15:00 PST = 23:00 UTC. Per-guest arrival
# slots live only in their eDocs; set CRUISE_START_UTC to the real slot if Heather shares it.
# Everything earlier (Days 1-2 inbound + the port morning) is kept in full as history.inbound.
# Anything Encore recorded before this is her previous sailing returning to San Pedro:
# kept in full under history.inbound, but not counted as part of this cruise.
CRUISE_START_UTC = "2026-11-29T23:00:00Z"
CRUISE_START_TAG = "20261129_230000"

# Sail-away 1-minute burst window: starts at 3:00 PM PST (23:00 UTC) on Nov 29, 2026 and stops
# automatically once Encore clears Angels Gate breakwater into open water (lat <= 33.700°N,
# sog >= 4 kn) with a fresh open-water bow-cam photo, or at the 5:30 PM PST (01:30 UTC) ceiling.
SAIL_AWAY_BURST_START_UTC = "2026-11-29T23:00:00Z"
SAIL_AWAY_OPEN_WATER_EARLIEST_UTC = "2026-11-30T00:15:00Z"
SAIL_AWAY_BURST_END_UTC = "2026-11-30T01:30:00Z"
ANGELS_GATE_CLEAR_LAT = 33.7000

SHIP = {
    "name": "Norwegian Encore",
    "line": "Norwegian Cruise Line",
    "class": "Breakaway Plus",
    "imo": 9751511,
    "mmsi": 311000879,
    "callsign": "C6EF4",
    "flag": "Bahamas",
    "built": 2019,
    "gross_tons": 169145,
    "length_ft": 1094,
    "beam_ft": 136,
    "decks": 20,
    "passengers": 3998,
    "crew": 1735,
    "webcam_url": "https://www.ncl.com/shipcams/encorecam/fullsize.jpg",
    "trackers": {
        "vesselfinder": "https://www.vesselfinder.com/vessels/details/9751511",
        "cruisemapper": "https://www.cruisemapper.com/ships/Norwegian-Encore-1518",
        "cruisingearth_cam": "https://www.cruisingearth.com/ship-webcams/norwegian-cruise-line/norwegian-encore/",
        "pavlus": "https://pavlus.com/ship-tracker/norwegian-cruise-line/",
    },
}

ITINERARY = [
    {
        "day": 1,
        "date": "2026-11-27",
        "phase": "pre-cruise",
        "title": "Travel Day — Arrival in SoCal",
        "location": "Los Angeles / South Bay, CA",
        "lat": 33.8553,
        "lon": -118.3907,
        "port_time": "Travel & Check-in",
        "news_query": "Hermosa Beach OR Los Angeles weather surf",
    },
    {
        "day": 2,
        "date": "2026-11-28",
        "phase": "pre-cruise",
        "title": "Hermosa Beach Pre-Cruise Night",
        "location": "Holiday Inn Express, 125 PCH, Hermosa Beach, CA",
        "lat": 33.8553,
        "lon": -118.3907,
        "port_time": "Hotel Stay — Ship arrives LA tomorrow AM",
        "news_query": "Hermosa Beach OR Manhattan Beach OR San Pedro California",
    },
    {
        "day": 3,
        "date": "2026-11-29",
        "phase": "embarkation",
        "title": "Embarkation — Port of Los Angeles",
        "location": "World Cruise Center, San Pedro, CA",
        "lat": 33.7490,
        "lon": -118.2775,
        "port_time": "Ship arrives 07:00 · Departs 16:00 PST",
        "news_query": "Port of Los Angeles OR San Pedro cruise",
    },
    {
        "day": 4,
        "date": "2026-11-30",
        "phase": "at-sea",
        "title": "At Sea — Southbound Baja Coast",
        "location": "Pacific Ocean (Off Baja California)",
        "lat": 28.2000,
        "lon": -115.8000,
        "port_time": "Full Sea Day — Cruising South",
        "news_query": "Baja California Pacific weather marine",
    },
    {
        "day": 5,
        "date": "2026-12-01",
        "phase": "port",
        "title": "Cabo San Lucas, Mexico",
        "location": "Cabo San Lucas, Baja California Sur",
        "lat": 22.8800,
        "lon": -109.9080,
        "port_time": "11:00 – 19:00 MST (Tender Port)",
        "news_query": "Cabo San Lucas news OR weather",
    },
    {
        "day": 6,
        "date": "2026-12-02",
        "phase": "port",
        "title": "Mazatlán, Mexico",
        "location": "Mazatlán, Sinaloa (Mexican Riviera)",
        "lat": 23.1970,
        "lon": -106.4230,
        "port_time": "08:00 – 18:00 MST",
        "news_query": "Mazatlan Sinaloa news OR weather",
    },
    {
        "day": 7,
        "date": "2026-12-03",
        "phase": "port",
        "title": "Puerto Vallarta, Mexico",
        "location": "Puerto Vallarta, Jalisco (Bahía de Banderas)",
        "lat": 20.6534,
        "lon": -105.2390,
        "port_time": "08:00 – 18:00 CST",
        "news_query": "Puerto Vallarta news OR weather",
    },
    {
        "day": 8,
        "date": "2026-12-04",
        "phase": "at-sea",
        "title": "At Sea — Northbound Pacific",
        "location": "Pacific Ocean (Off Baja Sur)",
        "lat": 24.5000,
        "lon": -112.5000,
        "port_time": "Full Sea Day — Cruising North",
        "news_query": "Baja California Sur Pacific weather",
    },
    {
        "day": 9,
        "date": "2026-12-05",
        "phase": "at-sea",
        "title": "At Sea — Approaching California",
        "location": "Pacific Ocean (Off Northern Baja)",
        "lat": 29.5000,
        "lon": -116.5000,
        "port_time": "Full Sea Day — Final Night Aboard",
        "news_query": "Southern California Pacific marine forecast",
    },
    {
        "day": 10,
        "date": "2026-12-06",
        "phase": "disembarkation",
        "title": "Disembarkation — Port of Los Angeles",
        "location": "World Cruise Center, San Pedro, CA",
        "lat": 33.7490,
        "lon": -118.2775,
        "port_time": "Arrives 07:00 PST · Travel Home",
        "news_query": "Los Angeles weather OR LAX airport",
    },
]

PORTS = [
    {"id": "hermosa", "name": "Hermosa Beach Hotel", "lat": 33.8553, "lon": -118.3907, "tz": "America/Los_Angeles", "day": "Day 2 (Nov 28)"},
    {"id": "la", "name": "Port of Los Angeles", "lat": 33.7490, "lon": -118.2775, "tz": "America/Los_Angeles", "day": "Day 3 & 10 (Nov 29 / Dec 6)"},
    {"id": "cabo", "name": "Cabo San Lucas", "lat": 22.8800, "lon": -109.9080, "tz": "America/Mazatlan", "day": "Day 5 (Dec 1)"},
    {"id": "mazatlan", "name": "Mazatlán", "lat": 23.1970, "lon": -106.4230, "tz": "America/Mazatlan", "day": "Day 6 (Dec 2)"},
    {"id": "pv", "name": "Puerto Vallarta", "lat": 20.6534, "lon": -105.2390, "tz": "America/Mexico_City", "day": "Day 7 (Dec 3)"},
]

BUOYS = [
    {"id": "46221", "name": "Santa Monica Bay", "lat": 33.855, "lon": -118.633},
    {"id": "46222", "name": "San Pedro Channel", "lat": 33.618, "lon": -118.317},
    {"id": "46086", "name": "San Clemente Basin", "lat": 32.499, "lon": -118.052},
    {"id": "46232", "name": "Point Loma South", "lat": 32.530, "lon": -117.431},
]

# Navigable maritime shipping track (San Pedro -> Angels Gate -> Gulf of Santa Catalina TSS
# -> Baja Pacific shipping lane -> Cabo -> Mazatlán -> Bahía de Banderas / PV -> northbound lane -> San Pedro)
ROUTE_WAYPOINTS = [
    # Outbound: World Cruise Center Berth 91–93 -> Main Channel -> Angels Gate -> Gulf of Santa Catalina southbound TSS
    [33.7460, -118.2760],
    [33.7365, -118.2750],
    [33.7200, -118.2680],
    [33.7050, -118.2520],  # Angels Gate
    [33.6550, -118.2530],  # Precautionary Area (south of Pt. Fermin)
    [33.5200, -118.2350],  # Southbound TSS lane (east of Catalina)
    [33.3400, -118.1750],  # Abreast Avalon / East End Catalina
    [32.9500, -117.9500],  # Gulf of Santa Catalina
    [32.4200, -117.6500],  # Off San Diego (west of Coronado Islands)
    # Baja California southbound shipping corridor (clear seaward of all islands & headlands)
    [31.7500, -117.2800],  # Off Punta Banda / Ensenada
    [30.3500, -116.5500],  # Off San Quintín
    [28.9500, -115.9800],
    [28.1500, -115.7800],  # West of Islas San Benito & Isla Cedros
    [27.4500, -115.2000],  # Clear SW of Punta Eugenia
    [26.1000, -113.6500],
    [24.5500, -112.3500],  # Clear SW of Cabo San Lázaro & Isla Santa Margarita
    [23.4500, -110.6500],  # Off Todos Santos
    [22.8350, -110.0300],  # Rounding Cabo Falso
    [22.8400, -109.9100],  # Rounding El Arco / Land's End
    [22.8800, -109.9040],  # Cabo San Lucas anchorage
    # Cabo -> Mazatlán across mouth of Sea of Cortez
    [22.8450, -109.8850],
    [22.9200, -108.9000],
    [23.0800, -107.4000],
    [23.1680, -106.4550],  # Mazatlán harbor approach (south of El Faro)
    [23.1940, -106.4210],  # Mazatlán cruise terminal
    # Mazatlán -> Puerto Vallarta (east of Islas Marías, rounding Punta Mita into Bahía de Banderas)
    [23.1680, -106.4550],
    [22.3500, -106.1500],
    [21.4500, -105.8500],  # Nayarit channel east of Islas Marías
    [20.7800, -105.7000],  # Clearing NW of Punta Mita
    [20.6350, -105.6300],  # Bahía de Banderas entrance (clear of Islas Marietas)
    [20.6480, -105.3800],
    [20.6534, -105.2420],  # Puerto Vallarta Terminal Marítima
    # Northbound return: PV -> open Pacific SW of Islas Marías & Cabo -> Baja northbound lane -> LA
    [20.6480, -105.3800],
    [20.5800, -105.7800],  # Clear west of Punta Mita
    [21.2500, -107.1000],  # Seaward SW of Islas Marías
    [22.6500, -109.9500],  # Passing ~12 nm SW of Cabo Falso
    [23.5000, -110.9500],
    [24.5500, -112.5500],  # Seaward of Cabo San Lázaro
    [26.2000, -114.0500],
    [27.5500, -115.4500],  # Seaward of Punta Eugenia
    [28.3000, -115.9500],  # West of San Benito & Cedros (matches Encore AIS corridor)
    [29.4300, -116.3600],
    [30.9800, -117.0300],
    [31.8900, -117.4300],
    [32.6000, -117.7400],
    [33.2500, -118.0800],  # Northbound Gulf of Santa Catalina TSS lane
    [33.5600, -118.1950],
    [33.6600, -118.2350],  # Precautionary Area
    [33.7050, -118.2520],  # Angels Gate
    [33.7220, -118.2680],
    [33.7460, -118.2760],  # World Cruise Center Berth 91–93
]

UA = "LuxRig-CruiseTracker/1.0 (DLX Studios; cruise.dlxstudios.ai)"


def http_get(url: str, timeout: int = 15, binary: bool = False, headers: dict | None = None):
    hdrs = {"User-Agent": UA}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        return raw if binary else raw.decode("utf-8", errors="replace")


def haversine_km(lat1, lon1, lat2, lon2):
    R = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * R * math.asin(math.sqrt(a)), 1)


def bearing_deg(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return round((math.degrees(math.atan2(y, x)) + 360) % 360, 0)


def deg_to_compass(deg):
    dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
    return dirs[int(round(deg / 22.5)) % 16]


def min_dist_to_route(lat, lon):
    """Find closest point on the planned cruise route (sampled along segments) and return (km, closest_lat, closest_lon)."""
    best_d = 999999.0
    best_pt = (ROUTE_WAYPOINTS[0][0], ROUTE_WAYPOINTS[0][1])
    for i in range(len(ROUTE_WAYPOINTS) - 1):
        lat1, lon1 = ROUTE_WAYPOINTS[i]
        lat2, lon2 = ROUTE_WAYPOINTS[i + 1]
        for step in range(11):
            t = step / 10.0
            slat = lat1 + (lat2 - lat1) * t
            slon = lon1 + (lon2 - lon1) * t
            d = haversine_km(lat, lon, slat, slon)
            if d < best_d:
                best_d = d
                best_pt = (round(slat, 4), round(slon, 4))
    return round(best_d, 1), best_pt[0], best_pt[1]


def init_db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    CAM_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    WEB_CAM_LATEST.parent.mkdir(parents=True, exist_ok=True)
    WEB_CAM_FRAMES.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute("""
        CREATE TABLE IF NOT EXISTS ais_track (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            collected_at TEXT NOT NULL,
            seen_at TEXT,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            sog REAL,
            cog REAL,
            heading REAL,
            destination TEXT,
            eta TEXT,
            source TEXT
        )
    """)
    c.execute("""
        CREATE TABLE IF NOT EXISTS snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            collected_at TEXT NOT NULL,
            trip_day INTEGER,
            family_lat REAL,
            family_lon REAL,
            ship_lat REAL,
            ship_lon REAL,
            temp_f REAL,
            wave_ft REAL,
            swell_period_s REAL,
            wind_mph REAL,
            pressure_hpa REAL,
            quake_count INTEGER,
            alert_count INTEGER,
            payload_json TEXT
        )
    """)
    c.execute("""
        CREATE TABLE IF NOT EXISTS earthquakes (
            usgs_id TEXT PRIMARY KEY,
            mag REAL,
            place TEXT,
            event_time_ms INTEGER,
            lat REAL,
            lon REAL,
            depth_km REAL,
            url TEXT,
            tsunami INTEGER,
            first_seen TEXT
        )
    """)
    conn.commit()
    hydrate_from_published(conn)
    return conn


def hydrate_from_published(conn: sqlite3.Connection):
    """Backfill any snapshots, AIS points, quakes, or cam frames present in docs/ but missing from local SQLite/archive."""
    docs_frames = ROOT / "docs" / "cam" / "frames"
    if docs_frames.exists():
        for f in sorted(docs_frames.glob("encore_*.jpg")):
            dst = CAM_DIR / f.name
            if not dst.exists():
                shutil.copy2(f, dst)

    pub_json = ROOT / "docs" / "data" / "voyage-data.json"
    if not pub_json.exists():
        return
    try:
        pub = json.loads(pub_json.read_text(encoding="utf-8"))
    except Exception:
        return

    c = conn.cursor()
    hist = pub.get("history", {}) or {}
    inbound = hist.get("inbound", {}) or {}
    existing_ais = {r[0] for r in c.execute("SELECT collected_at FROM ais_track").fetchall()}
    for pt in (inbound.get("ais_track", []) or []) + (hist.get("ais_track", []) or []):
        cat = pt.get("collected_at")
        if cat and cat not in existing_ais and pt.get("lat") is not None and pt.get("lon") is not None:
            c.execute(
                """INSERT INTO ais_track (collected_at, seen_at, lat, lon, sog, cog, heading, destination, eta, source)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (cat, pt.get("seen_at"), pt["lat"], pt["lon"], pt.get("sog"), None, pt.get("heading"), None, None, "published-sync"),
            )
            existing_ais.add(cat)

    existing_snaps = {r[0] for r in c.execute("SELECT collected_at FROM snapshots").fetchall()}
    for sn in (inbound.get("snapshots", []) or []) + (hist.get("snapshots", []) or []):
        cat = sn.get("collected_at")
        if cat and cat not in existing_snaps:
            c.execute(
                """INSERT INTO snapshots (collected_at, trip_day, family_lat, family_lon, ship_lat, ship_lon,
                   temp_f, wave_ft, swell_period_s, wind_mph, pressure_hpa, quake_count, alert_count, payload_json)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    cat, sn.get("trip_day"), None, None, None, None,
                    sn.get("temp_f"), sn.get("wave_ft"), sn.get("swell_period_s"),
                    sn.get("wind_mph"), sn.get("pressure_hpa"), sn.get("quake_count"), 0, None,
                ),
            )
            existing_snaps.add(cat)

    for q in pub.get("earthquakes", {}).get("all", []):
        if q.get("id"):
            c.execute(
                """INSERT INTO earthquakes (usgs_id, mag, place, event_time_ms, lat, lon, depth_km, url, tsunami, first_seen)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(usgs_id) DO UPDATE SET
                     mag=excluded.mag, place=excluded.place, depth_km=excluded.depth_km, tsunami=excluded.tsunami""",
                (
                    q["id"], q.get("mag"), q.get("place"), q.get("time_ms"),
                    q.get("lat"), q.get("lon"), q.get("depth_km"), q.get("url"),
                    q.get("tsunami", 0), pub.get("generated_at", ""),
                ),
            )
    conn.commit()


def get_active_day(now_utc: datetime.datetime):
    # Use PST (UTC-8) for trip day matching
    pst = now_utc - datetime.timedelta(hours=8)
    today_str = pst.strftime("%Y-%m-%d")
    for item in ITINERARY:
        if item["date"] == today_str:
            return item
    if today_str < ITINERARY[0]["date"]:
        return ITINERARY[0]
    return ITINERARY[-1]


def fetch_ais():
    try:
        data = json.loads(http_get(f"https://ais.openwaters.io/v1/vessels/{SHIP['mmsi']}"))
        coords = data.get("geometry", {}).get("coordinates", [None, None])
        props = data.get("properties", {})
        if coords[0] is not None and coords[1] is not None:
            return {
                "lat": round(float(coords[1]), 5),
                "lon": round(float(coords[0]), 5),
                "sog": props.get("sog"),
                "cog": props.get("cog"),
                "heading": props.get("heading"),
                "destination": props.get("destination"),
                "eta": props.get("eta"),
                "seen": props.get("seen"),
                "source": props.get("source", "openwaters-ais"),
                "status": "live",
            }
    except Exception as e:
        return {"status": "error", "error": str(e)}
    return {"status": "unavailable"}


def _latest_saved_cam_frame():
    candidates = []
    for d in (CAM_DIR, ROOT / "docs" / "cam" / "frames"):
        if d.exists():
            candidates.extend(d.glob("encore_*.jpg"))
    if not candidates:
        return None, None
    newest = sorted(candidates, key=lambda p: p.name)[-1]
    try:
        raw = newest.read_bytes()
        return newest.stem.replace("encore_", ""), hashlib.sha256(raw).hexdigest()
    except Exception:
        return None, None


def fetch_bridge_cam(now_tag: str):
    CAM_DIR.mkdir(parents=True, exist_ok=True)
    WEB_CAM_LATEST.parent.mkdir(parents=True, exist_ok=True)
    try:
        cam_url = f"{SHIP['webcam_url']}?t={int(time.time())}"
        img = http_get(cam_url, timeout=20, binary=True, headers={"Cache-Control": "no-cache"})
        if len(img) > 5000:
            sha = hashlib.sha256(img).hexdigest()
            prev_tag, prev_sha = _latest_saved_cam_frame()
            # Save a new timelapse frame only when NCL's 5-min image changed (or right as 3:00 PM PST boarding opens)
            force_boarding_opener = bool(prev_tag and prev_tag < CRUISE_START_TAG and now_tag >= CRUISE_START_TAG)
            is_new = bool(sha != prev_sha or prev_sha is None or force_boarding_opener)
            WEB_CAM_LATEST.write_bytes(img)
            if is_new:
                archive_file = CAM_DIR / f"encore_{now_tag}.jpg"
                archive_file.write_bytes(img)
                captured_at = now_tag
            else:
                captured_at = prev_tag or now_tag
            return (
                {
                    "status": "ok",
                    "new_frame": is_new,
                    "sha256": sha[:12],
                    "bytes": len(img),
                    "path": "/cam/latest.jpg",
                    "captured_at": captured_at,
                },
                img,
            )
    except Exception as e:
        return {"status": "error", "error": str(e)}, None
    return {"status": "empty"}, None


def fetch_weather_and_marine(lat: float, lon: float, tz: str = "America/Los_Angeles"):
    res = {"weather": None, "marine": None, "daily": None}
    try:
        w_url = (
            f"https://api.open-meteo.com/v1/forecast?latitude={lat:.4f}&longitude={lon:.4f}"
            f"&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,"
            f"weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m"
            f"&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,weather_code"
            f"&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone={urllib.parse.quote(tz)}&forecast_days=5"
        )
        w = json.loads(http_get(w_url))
        res["weather"] = w.get("current")
        res["daily"] = w.get("daily")
    except Exception as e:
        res["weather_error"] = str(e)

    try:
        # Slight offshore offset if onshore so marine grid cell hits ocean
        m_lon = lon - 0.08 if lon < -115 else lon - 0.05
        m_url = (
            f"https://marine-api.open-meteo.com/v1/marine?latitude={lat:.4f}&longitude={m_lon:.4f}"
            f"&current=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,"
            f"swell_wave_period,sea_surface_temperature"
            f"&length_unit=imperial&timezone={urllib.parse.quote(tz)}"
        )
        m = json.loads(http_get(m_url))
        cur = m.get("current", {})
        if cur and cur.get("sea_surface_temperature") is not None:
            # Marine API returns SST in Celsius; add Fahrenheit convenience field
            sst_c = cur["sea_surface_temperature"]
            cur["sea_surface_temp_c"] = round(sst_c, 1)
            cur["sea_surface_temp_f"] = round(sst_c * 9 / 5 + 32, 1)
        res["marine"] = cur
    except Exception as e:
        res["marine_error"] = str(e)
    return res


def fetch_buoys():
    results = []
    for b in BUOYS:
        entry = dict(b)
        try:
            lines = http_get(f"https://www.ndbc.noaa.gov/data/realtime2/{b['id']}.txt", timeout=10).splitlines()
            if len(lines) >= 3:
                headers = lines[0].lstrip("#").split()
                vals = lines[2].split()
                row = dict(zip(headers, vals))
                wvht_m = None if row.get("WVHT") in (None, "MM") else float(row["WVHT"])
                wtmp_c = None if row.get("WTMP") in (None, "MM") else float(row["WTMP"])
                entry.update({
                    "status": "live",
                    "observed_utc": f"{row.get('YY')}-{row.get('MM')}-{row.get('DD')}T{row.get('hh')}:{row.get('mm')}Z",
                    "wave_m": wvht_m,
                    "wave_ft": round(wvht_m * 3.28084, 1) if wvht_m is not None else None,
                    "dominant_period_s": None if row.get("DPD") in (None, "MM") else float(row["DPD"]),
                    "mean_wave_dir": None if row.get("MWD") in (None, "MM") else int(float(row["MWD"])),
                    "water_temp_c": wtmp_c,
                    "water_temp_f": round(wtmp_c * 9 / 5 + 32, 1) if wtmp_c is not None else None,
                })
            else:
                entry["status"] = "no-data"
        except Exception as e:
            entry["status"] = "error"
            entry["error"] = str(e)
        results.append(entry)
    return results


def fetch_earthquakes(family_lat: float, family_lon: float, ship_lat: float, ship_lon: float):
    # Query entire trip window (since 2026-11-27T00:00:00Z) across the whole LA->PV Pacific corridor
    # Bounding box: lat 18..36, lon -121..-103, minmag 1.5 (catches micro-aftershocks near Hermosa too)
    url = (
        "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson"
        "&starttime=2026-11-27T00:00:00"
        "&minlatitude=18.0&maxlatitude=36.0&minlongitude=-121.0&maxlongitude=-103.0"
        "&minmagnitude=1.5&orderby=time&limit=500"
    )
    hotel_lat, hotel_lon = 33.8553, -118.3907
    port_lat, port_lon = 33.7490, -118.2775
    quakes = []
    try:
        data = json.loads(http_get(url, timeout=20))
        for feat in data.get("features", []):
            p = feat.get("properties", {})
            g = feat.get("geometry", {}).get("coordinates", [0, 0, 0])
            qlon, qlat, depth = float(g[0]), float(g[1]), round(float(g[2]), 1)
            types_str = str(p.get("types") or "")
            d_hotel = haversine_km(hotel_lat, hotel_lon, qlat, qlon)
            d_port = haversine_km(port_lat, port_lon, qlat, qlon)
            d_route, rlat, rlon = min_dist_to_route(qlat, qlon)
            brg = bearing_deg(hotel_lat, hotel_lon, qlat, qlon)
            quakes.append({
                "id": feat.get("id"),
                "mag": round(float(p.get("mag") or 0), 2),
                "place": p.get("place", "Unknown"),
                "time_ms": p.get("time"),
                "time_iso": datetime.datetime.fromtimestamp(
                    (p.get("time") or 0) / 1000, tz=datetime.timezone.utc
                ).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "lat": round(qlat, 4),
                "lon": round(qlon, 4),
                "depth_km": depth,
                "tsunami": int(p.get("tsunami") or 0),
                "felt": p.get("felt"),
                "cdi": p.get("cdi"),
                "mmi": p.get("mmi"),
                "pager_alert": p.get("alert"),
                "shakealert": "shake-alert" in types_str,
                "url": p.get("url"),
                "dist_family_km": haversine_km(family_lat, family_lon, qlat, qlon),
                "dist_hotel_km": d_hotel,
                "dist_hotel_mi": round(d_hotel * 0.621371, 1),
                "bearing_from_hotel": f"{deg_to_compass(brg)} ({int(brg)}°)",
                "dist_port_km": d_port,
                "dist_port_mi": round(d_port * 0.621371, 1),
                "dist_route_km": d_route,
                "dist_route_mi": round(d_route * 0.621371, 1),
                "closest_route_pt": [rlat, rlon],
                "dist_ship_km": haversine_km(ship_lat, ship_lon, qlat, qlon) if ship_lat else None,
            })
    except Exception as e:
        return [], str(e)
    return quakes, None


def fetch_undersea_and_tides():
    """Fetch NOAA CO-OPS coastal tide/water-level sensors + DART undersea tsunami bottom-pressure status."""
    coops_stations = [
        {"id": "9410660", "name": "Los Angeles Outer Harbor (San Pedro)", "lat": 33.7200, "lon": -118.2720},
        {"id": "9410840", "name": "Santa Monica Pier (Near Hermosa)", "lat": 34.0083, "lon": -118.5000},
        {"id": "9410170", "name": "San Diego Bay", "lat": 32.7142, "lon": -117.1736},
    ]
    tides = []
    for st in coops_stations:
        row = dict(st)
        try:
            wl_url = (
                f"https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?date=latest"
                f"&station={st['id']}&product=water_level&datum=MLLW&time_zone=gmt&units=english&format=json"
            )
            wl = json.loads(http_get(wl_url, timeout=10))
            d = (wl.get("data") or [{}])[0]
            row["water_level_ft"] = float(d["v"]) if d.get("v") else None
            row["observed_utc"] = d.get("t")
            row["status"] = "live" if d.get("v") else "no-data"
        except Exception as e:
            row["status"] = "error"
            row["error"] = str(e)
        tides.append(row)

    dart_stations = [
        {"id": "46411", "name": "DART 46411 · Mendocino (North CA Deep Ocean)", "depth_m": 4280, "lat": 39.342, "lon": -127.068},
        {"id": "46412", "name": "DART 46412 · San Diego (175nm W of SD)", "depth_m": 3751, "lat": 32.400, "lon": -120.582},
        {"id": "43412", "name": "DART 43412 · SW Manzanillo (Mexican Riviera)", "depth_m": 3205, "lat": 16.020, "lon": -107.000},
        {"id": "43413", "name": "DART 43413 · S Acapulco (East Pacific)", "depth_m": 3433, "lat": 10.927, "lon": -100.012},
    ]
    dart = []
    for ds in dart_stations:
        entry = dict(ds)
        try:
            lines = http_get(f"https://www.ndbc.noaa.gov/data/realtime2/{ds['id']}.dart", timeout=8).splitlines()
            if len(lines) >= 3:
                parts = lines[2].split()
                entry["status"] = "live"
                entry["observed_utc"] = f"{parts[0]}-{parts[1]}-{parts[2]}T{parts[3]}:{parts[4]}Z"
                entry["water_col_m"] = float(parts[7]) if len(parts) > 7 else None
            else:
                entry["status"] = "standby"
        except Exception:
            entry["status"] = "maintenance / adrift"
        dart.append(entry)
    return {"coops_tides": tides, "dart_undersea": dart}


def _aqi_category(aqi: float) -> str:
    if aqi <= 50:
        return "Good"
    if aqi <= 100:
        return "Moderate"
    if aqi <= 150:
        return "Unhealthy for sensitive groups"
    if aqi <= 200:
        return "Unhealthy"
    return "Very unhealthy"


def fetch_senses():
    """Light-adjacent coastal facts for the bubble: air, tides, harbor current, NWS wording."""
    # The voyage window is entirely PST (UTC-8). Stdlib zoneinfo has no tzdata on this host.
    la = datetime.timezone(datetime.timedelta(hours=-8))
    now = datetime.datetime.now(la)
    today = now.date()
    tomorrow = today + datetime.timedelta(days=1)
    begin = today.strftime("%Y%m%d")
    end = (tomorrow + datetime.timedelta(days=1)).strftime("%Y%m%d")
    senses = {"air": None, "tide": {}, "current": None, "marine": []}

    try:
        aq_url = (
            "https://air-quality-api.open-meteo.com/v1/air-quality"
            "?latitude=33.8553&longitude=-118.3907&current=us_aqi,pm2_5"
        )
        cur = json.loads(http_get(aq_url, timeout=12)).get("current") or {}
        if cur.get("us_aqi") is not None:
            senses["air"] = {
                "us_aqi": round(float(cur["us_aqi"])),
                "pm2_5": round(float(cur["pm2_5"]), 1) if cur.get("pm2_5") is not None else None,
                "category": _aqi_category(float(cur["us_aqi"])),
            }
    except Exception as e:
        senses["air_error"] = str(e)

    def hilo(station: str):
        url = (
            "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter"
            f"?begin_date={begin}&end_date={end}&station={station}&product=predictions"
            "&datum=MLLW&time_zone=lst_ldt&interval=hilo&units=english&format=json"
        )
        return json.loads(http_get(url, timeout=12)).get("predictions") or []

    def next_extreme(preds, kind: str):
        best = None
        for p in preds:
            if p.get("type") != kind or not p.get("t"):
                continue
            stamp = datetime.datetime.strptime(p["t"], "%Y-%m-%d %H:%M").replace(tzinfo=la)
            if stamp < now:
                continue
            if best is None or stamp < best[0]:
                best = (stamp, {"time": p["t"], "ft": round(float(p["v"]), 1)})
        return best[1] if best else None

    try:
        beach = hilo("9410840")
        senses["tide"]["beach"] = {
            "name": "Santa Monica Pier",
            "next_high": next_extreme(beach, "H"),
            "next_low": next_extreme(beach, "L"),
        }
    except Exception as e:
        senses["tide_error"] = str(e)

    try:
        harbor_url = (
            "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter"
            f"?begin_date={tomorrow.strftime('%Y%m%d')}&end_date={tomorrow.strftime('%Y%m%d')}"
            "&station=9410660&product=predictions&datum=MLLW&time_zone=lst_ldt"
            "&interval=h&units=english&format=json"
        )
        hourly = json.loads(http_get(harbor_url, timeout=12)).get("predictions") or []
        want = {}
        for hour in (7, 16):
            key = f"{tomorrow.isoformat()} {hour:02d}:00"
            hit = next((p for p in hourly if p.get("t") == key), None)
            if hit:
                want[f"at_{hour:02d}00"] = {"time": hit["t"], "ft": round(float(hit["v"]), 1)}
        senses["tide"]["harbor"] = {"name": "Los Angeles Outer Harbor", **want}
    except Exception as e:
        senses["harbor_tide_error"] = str(e)

    try:
        cur_url = (
            "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter"
            f"?begin_date={tomorrow.strftime('%Y%m%d')}&end_date={tomorrow.strftime('%Y%m%d')}"
            "&station=lb0101&product=currents_predictions&time_zone=lst_ldt"
            "&interval=30&units=english&format=json"
        )
        cp = (json.loads(http_get(cur_url, timeout=12)).get("current_predictions") or {}).get("cp") or []
        key = f"{tomorrow.isoformat()} 16:00"
        hit = next((p for p in cp if p.get("Time") == key), None)
        if hit:
            vel = float(hit["Velocity_Major"])
            flow = "slack" if abs(vel) < 0.05 else ("flood" if vel > 0 else "ebb")
            senses["current"] = {
                "name": "Queens Gate, LA Harbor entrance",
                "station": "lb0101",
                "time": hit["Time"],
                "velocity_kn": round(vel, 2),
                "flow": flow,
            }
    except Exception as e:
        senses["current_error"] = str(e)

    try:
        zone = json.loads(http_get(
            "https://api.weather.gov/zones/forecast/PZZ655/forecast",
            timeout=12,
            headers={"Accept": "application/geo+json"},
        ))
        periods = (zone.get("properties") or {}).get("periods") or []
        senses["marine"] = [
            {"name": p.get("name"), "text": p.get("detailedForecast")}
            for p in periods[:6]
            if p.get("detailedForecast")
        ]
    except Exception as e:
        senses["marine_error"] = str(e)

    return senses


def fetch_storms_and_tsunami():
    """Fetch NHC Eastern Pacific Tropical Outlook + Pacific Tsunami Warning Center Atom."""
    nhc_items = []
    try:
        xml_txt = http_get("https://www.nhc.noaa.gov/index-ep.xml", timeout=12)
        root = ET.fromstring(xml_txt)
        for item in root.findall("./channel/item")[:5]:
            nhc_items.append({
                "title": item.findtext("title") or "",
                "pubDate": item.findtext("pubDate") or "",
                "link": item.findtext("link") or "",
            })
    except Exception as e:
        nhc_items.append({"title": f"NHC feed unavailable ({e})", "pubDate": "", "link": ""})

    tsunami_items = []
    try:
        xml_txt = http_get("https://www.tsunami.gov/events/xml/PAAQAtom.xml", timeout=12)
        root = ET.fromstring(xml_txt)
        ns = {"a": "http://www.w3.org/2005/Atom"}
        for entry in root.findall("a:entry", ns)[:4]:
            tsunami_items.append({
                "title": entry.findtext("a:title", default="", namespaces=ns),
                "updated": entry.findtext("a:updated", default="", namespaces=ns),
                "summary": (entry.findtext("a:summary", default="", namespaces=ns) or "")[:240],
            })
    except Exception as e:
        tsunami_items.append({"title": f"PTWC feed unavailable ({e})", "updated": "", "summary": ""})

    return {"nhc_epac": nhc_items, "tsunami_ptwc": tsunami_items}


def fetch_predictive_path():
    """Forecast wave height, swell & wind along each day's scheduled ship position."""
    forecast = []
    for leg in ITINERARY:
        if leg["day"] < 2:
            continue
        item = {
            "day": leg["day"],
            "date": leg["date"],
            "title": leg["title"],
            "lat": leg["lat"],
            "lon": leg["lon"],
        }
        try:
            w_url = (
                f"https://api.open-meteo.com/v1/forecast?latitude={leg['lat']:.3f}&longitude={leg['lon']:.3f}"
                f"&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_gusts_10m_max,precipitation_probability_max"
                f"&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America/Los_Angeles&start_date={leg['date']}&end_date={leg['date']}"
            )
            w = json.loads(http_get(w_url, timeout=10)).get("daily", {})
            item["temp_max_f"] = (w.get("temperature_2m_max") or [None])[0]
            item["temp_min_f"] = (w.get("temperature_2m_min") or [None])[0]
            item["wind_max_mph"] = (w.get("wind_speed_10m_max") or [None])[0]
            item["gust_max_mph"] = (w.get("wind_gusts_10m_max") or [None])[0]
            item["precip_prob"] = (w.get("precipitation_probability_max") or [None])[0]
        except Exception:
            pass
        try:
            m_url = (
                f"https://marine-api.open-meteo.com/v1/marine?latitude={leg['lat']:.3f}&longitude={leg['lon'] - 0.1:.3f}"
                f"&daily=wave_height_max,wave_period_max&length_unit=imperial&timezone=America/Los_Angeles"
                f"&start_date={leg['date']}&end_date={leg['date']}"
            )
            m = json.loads(http_get(m_url, timeout=10)).get("daily", {})
            item["wave_max_ft"] = (m.get("wave_height_max") or [None])[0]
            item["wave_period_max_s"] = (m.get("wave_period_max") or [None])[0]
        except Exception:
            pass
        # Risk tag
        wmax = item.get("wave_max_ft") or 0
        gmax = item.get("gust_max_mph") or 0
        if wmax >= 8 or gmax >= 30:
            item["sea_rating"] = "ROUGH"
        elif wmax >= 5 or gmax >= 20:
            item["sea_rating"] = "MODERATE"
        else:
            item["sea_rating"] = "CALM"
        forecast.append(item)
    return forecast


def build_concerns(quakes, alerts, predictive_path, storms):
    concerns = []
    near_big = [q for q in quakes if q["mag"] >= 3.0 and q["dist_family_km"] <= 150]
    if near_big:
        top = max(near_big, key=lambda x: x["mag"])
        total_felt = sum(int(q.get("felt") or 0) for q in near_big)
        concerns.append({
            "level": "HIGH" if top["mag"] >= 4.5 else "ELEVATED",
            "category": "OFFSHORE QUAKES",
            "title": f"{len(near_big)} quakes M3.0+ near Hermosa/Manhattan Beach (Peak M{top['mag']:.2f})",
            "detail": f"Closest cluster off South Bay coast; {total_felt} USGS DYFI crowdsourced felt reports logged. Zero tsunami threat.",
        })
    for al in alerts:
        concerns.append({
            "level": "ELEVATED",
            "category": "NWS MARINE ALERT",
            "title": al.get("event") or "Active Advisory",
            "detail": al.get("headline") or "",
        })
    rough_days = [d for d in predictive_path if d.get("sea_rating") == "ROUGH"]
    if rough_days:
        concerns.append({
            "level": "ELEVATED",
            "category": "PREDICTIVE SEA STATE",
            "title": f"Rough seas forecast on {len(rough_days)} voyage leg(s)",
            "detail": ", ".join(f"Day {d['day']} ({d.get('wave_max_ft')} ft / {d.get('gust_max_mph')} mph gusts)" for d in rough_days),
        })
    if not concerns:
        concerns.append({
            "level": "NOMINAL",
            "category": "ALL CLEAR",
            "title": "No active hazards detected along the Mexican Riviera corridor",
            "detail": "Monitoring USGS, NWS, NHC Eastern Pacific, and Pacific Tsunami Warning Center continuously.",
        })
    return concerns


def fetch_nws_alerts(lat: float, lon: float):
    alerts = []
    try:
        data = json.loads(http_get(f"https://api.weather.gov/alerts/active?point={lat:.4f},{lon:.4f}", timeout=12))
        for feat in data.get("features", []):
            p = feat.get("properties", {})
            alerts.append({
                "id": p.get("id"),
                "event": p.get("event"),
                "severity": p.get("severity"),
                "urgency": p.get("urgency"),
                "headline": p.get("headline"),
                "expires": p.get("expires"),
                "area": p.get("areaDesc"),
                "sender": p.get("senderName"),
            })
    except Exception:
        pass
    return alerts


def fetch_space_weather():
    """Fetch live NOAA SWPC Planetary Kp-index (geomagnetic storm scale 0-9)."""
    try:
        rows = json.loads(http_get("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json", timeout=10))
        if rows:
            def parse_row(r):
                if isinstance(r, dict):
                    return {"time": r.get("time_tag", ""), "kp": float(r.get("Kp", 0))}
                return {"time": r[0], "kp": float(r[1])}
            parsed = [parse_row(r) for r in rows if (isinstance(r, dict) and r.get("Kp") is not None) or (isinstance(r, list) and len(r) > 1 and r[0] != "time_tag")]
            if parsed:
                latest = parsed[-1]
                kp = latest["kp"]
                scale = "G3+ STRONG STORM" if kp >= 7 else "G1-G2 STORM" if kp >= 5 else "ACTIVE" if kp >= 4 else "QUIET"
                return {
                    "status": "live",
                    "observed_utc": latest["time"],
                    "kp": kp,
                    "scale": scale,
                    "recent": parsed[-12:],
                }
    except Exception as e:
        return {"status": "error", "error": str(e)}
    return {"status": "unavailable"}


def fetch_radar_meta():
    """Fetch latest RainViewer public precipitation radar tile path."""
    try:
        rv = json.loads(http_get("https://api.rainviewer.com/public/weather-maps.json", timeout=10))
        past = rv.get("radar", {}).get("past", [])
        if past:
            latest = past[-1]
            return {
                "host": rv.get("host", "https://tilecache.rainviewer.com"),
                "path": latest.get("path"),
                "time": latest.get("time"),
                "tile_url": f"{rv.get('host', 'https://tilecache.rainviewer.com')}{latest.get('path')}/256/{{z}}/{{x}}/{{y}}/2/1_1.png",
            }
    except Exception as e:
        return {"error": str(e)}
    return {}


def fetch_happening_now(query: str):
    items = []
    try:
        q = urllib.parse.quote(f"({query}) when:7d")
        xml_txt = http_get(f"https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en", timeout=12)
        root = ET.fromstring(xml_txt)
        for item in root.findall("./channel/item")[:10]:
            title = item.findtext("title") or ""
            link = item.findtext("link") or ""
            pub = item.findtext("pubDate") or ""
            source_el = item.find("source")
            source = source_el.text if source_el is not None else ""
            items.append({"title": title, "link": link, "published": pub, "source": source})
    except Exception as e:
        items.append({"title": f"News feed temporarily unavailable ({e})", "link": "", "published": "", "source": "System"})
    return items


def _git(*args, check=False):
    return subprocess.run(
        ["git", "-C", str(ROOT), *args],
        check=check,
        capture_output=True,
        text=True,
        creationflags=SUBPROC_FLAGS,
    )


def _acquire_lock() -> bool:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if LOCK_PATH.exists():
        try:
            age_s = time.time() - LOCK_PATH.stat().st_mtime
            if age_s < 150:
                return False
        except Exception:
            pass
    try:
        LOCK_PATH.write_text(f"{os.getpid()} {int(time.time())}\n", encoding="utf-8")
        return True
    except Exception:
        return True


def _release_lock():
    try:
        LOCK_PATH.unlink(missing_ok=True)
    except Exception:
        pass


def _read_published_snapshot(now_utc: datetime.datetime):
    pub_json = ROOT / "docs" / "data" / "voyage-data.json"
    if not pub_json.exists():
        return None, 999.0
    try:
        pub = json.loads(pub_json.read_text(encoding="utf-8"))
        gen = pub.get("generated_at", "")
        if gen:
            gen_dt = datetime.datetime.fromisoformat(gen.replace("Z", "+00:00"))
            age_m = (now_utc - gen_dt).total_seconds() / 60.0
            return pub, age_m
        return pub, 999.0
    except Exception:
        return None, 999.0


def _ais_moved(ais: dict, prev_ais: dict) -> bool:
    if ais.get("status") != "live" or ais.get("lat") is None or ais.get("lon") is None:
        return False
    if prev_ais.get("lat") is None or prev_ais.get("lon") is None:
        return True
    lat_diff = abs(float(ais["lat"]) - float(prev_ais["lat"]))
    lon_diff = abs(float(ais["lon"]) - float(prev_ais["lon"]))
    sog_now = float(ais.get("sog") or 0.0)
    sog_prev = float(prev_ais.get("sog") or 0.0)
    sog_diff = abs(sog_now - sog_prev)
    hdg_diff = 0.0
    if ais.get("heading") is not None and prev_ais.get("heading") is not None:
        h1, h2 = float(ais["heading"]), float(prev_ais["heading"])
        hdg_diff = min((h1 - h2) % 360.0, (h2 - h1) % 360.0)
    return (
        lat_diff >= 0.00025
        or lon_diff >= 0.00025
        or sog_diff >= 0.4
        or (sog_now >= 0.5 and hdg_diff >= 3.0)
    )


def git_sync():
    """Bring the repo up to origin/main before reading docs/. Clears stuck rebases or autostash conflicts on generated web/public files."""
    git_dir = ROOT / ".git"
    if (git_dir / "rebase-merge").exists() or (git_dir / "rebase-apply").exists():
        print("[GIT] Aborting a stuck rebase from an earlier run.")
        _git("rebase", "--abort")
    # Clear unmerged or dirty generated copies under web/public (regenerated every run; history lives in data/ and docs/)
    _git("reset", "HEAD", "--", "web/public/data/voyage-data.json", "web/public/cam")
    _git("checkout", "--", "web/public/data/voyage-data.json", "web/public/cam")
    res = _git("pull", "--rebase", "--autostash", "-X", "theirs", "origin", "main")
    if res.returncode != 0:
        print(f"[GIT WARN] pull failed: {res.stderr.strip()[:300]}")
        if (git_dir / "rebase-merge").exists() or (git_dir / "rebase-apply").exists():
            _git("rebase", "--abort")


def _maybe_relay_sail_away_burst(start_epoch: float):
    """During the Day 3 sail-away window, let LuxRig's existing 15-min task relay 1-min ticks automatically."""
    slot_deadline = start_epoch + 13 * 60 + 50  # Exit 70s before the next 15-min scheduled run
    burst_start_s = datetime.datetime.fromisoformat(SAIL_AWAY_BURST_START_UTC.replace("Z", "+00:00")).timestamp()
    burst_end_s = datetime.datetime.fromisoformat(SAIL_AWAY_BURST_END_UTC.replace("Z", "+00:00")).timestamp()

    if slot_deadline <= burst_start_s or time.time() >= burst_end_s or SAIL_AWAY_DONE_PATH.exists():
        return

    print("[SAIL-AWAY RELAY] Armed 1-minute burst checks for this 15-minute collector slot.")
    while not SAIL_AWAY_DONE_PATH.exists():
        now_s = time.time()
        target_s = max(burst_start_s + 2.0, math.floor(now_s / 60.0) * 60.0 + 62.0)
        if target_s > slot_deadline or target_s > burst_end_s:
            break
        sleep_s = target_s - time.time()
        if sleep_s > 0:
            time.sleep(sleep_s)
        if SAIL_AWAY_DONE_PATH.exists():
            break
        if not _acquire_lock():
            continue
        try:
            t_utc = datetime.datetime.now(datetime.timezone.utc)
            _run_locked(
                t_utc,
                t_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
                t_utc.strftime("%Y%m%d_%H%M%S"),
                burst_tick=True,
            )
        except Exception as e:
            print(f"[BURST WARN] {e}")
        finally:
            _release_lock()


def run():
    start_epoch = time.time()
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    now_iso = now_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
    now_tag = now_utc.strftime("%Y%m%d_%H%M%S")
    burst_tick = "--burst-tick" in sys.argv

    if burst_tick:
        if now_iso < SAIL_AWAY_BURST_START_UTC:
            print(f"[BURST WAIT] {now_iso} is before {SAIL_AWAY_BURST_START_UTC} (3:00 PM PST).")
            return
        if now_iso > SAIL_AWAY_BURST_END_UTC:
            print(f"[BURST DONE] Past {SAIL_AWAY_BURST_END_UTC} ceiling — back to 15-min schedule.")
            return
        if SAIL_AWAY_DONE_PATH.exists():
            print("[BURST DONE] Encore already cleared Angels Gate into open water — back to 15-min schedule.")
            return

    if not _acquire_lock():
        print("[SKIP] Another collector tick is currently active.")
        return

    try:
        _run_locked(now_utc, now_iso, now_tag, burst_tick)
    finally:
        _release_lock()

    if (
        "--publish" in sys.argv
        and not burst_tick
        and "--if-stale" not in sys.argv
        and not os.environ.get("GITHUB_ACTIONS")
    ):
        _maybe_relay_sail_away_burst(start_epoch)


def _run_locked(now_utc: datetime.datetime, now_iso: str, now_tag: str, burst_tick: bool):
    if burst_tick:
        prev_pub, age_m = _read_published_snapshot(now_utc)
        ais = fetch_ais()
        cam, cam_bytes = fetch_bridge_cam(now_tag)
        cam_is_new = bool(cam.get("new_frame"))
        prev_gen = (prev_pub or {}).get("generated_at", "")
        rollover_needed = bool(now_iso >= CRUISE_START_UTC and prev_gen < CRUISE_START_UTC)
        stale_10m = bool(age_m >= 10.0 or prev_pub is None)
        ais_changed = _ais_moved(ais, ((prev_pub or {}).get("ship") or {}).get("ais") or {})

        if not (cam_is_new or rollover_needed or stale_10m or ais_changed):
            print(f"[BURST IDLE] {now_iso} | Cam unchanged & ship stationary (snapshot {age_m:.1f}m old).")
            return

        if "--publish" in sys.argv:
            git_sync()
            prev_pub, age_m = _read_published_snapshot(now_utc)
            stale_10m = bool(age_m >= 10.0 or prev_pub is None)
    else:
        if "--publish" in sys.argv:
            git_sync()
        prev_pub, age_m = _read_published_snapshot(now_utc)
        if "--if-stale" in sys.argv:
            idx = sys.argv.index("--if-stale")
            min_age_m = float(sys.argv[idx + 1]) if idx + 1 < len(sys.argv) else 12.0
            if prev_pub is not None and age_m < min_age_m:
                print(f"[SKIP] Published snapshot is {age_m:.1f}m old (< {min_age_m}m threshold).")
                return
        ais = fetch_ais()
        cam, cam_bytes = fetch_bridge_cam(now_tag)
        cam_is_new = bool(cam.get("new_frame"))
        rollover_needed = False
        stale_10m = True
        ais_changed = True

    conn = init_db()
    cur = conn.cursor()

    active_day = get_active_day(now_utc)

    # Determine family location: pre-cruise (Days 1-2) = hotel; embarkation morning / disembarkation = port; cruise = live ship AIS
    pst_now = now_utc - datetime.timedelta(hours=8)
    if active_day["day"] <= 2:
        family_lat, family_lon = active_day["lat"], active_day["lon"]
        family_mode = "hotel"
    elif active_day["phase"] == "disembarkation" or (active_day["phase"] == "embarkation" and pst_now.hour < 13):
        family_lat, family_lon = active_day["lat"], active_day["lon"]
        family_mode = "port"
    elif ais.get("status") == "live":
        family_lat, family_lon = ais["lat"], ais["lon"]
        family_mode = "ship-ais"
    else:
        family_lat, family_lon = active_day["lat"], active_day["lon"]
        family_mode = "itinerary-est"

    ship_lat = ais.get("lat") or active_day["lat"]
    ship_lon = ais.get("lon") or active_day["lon"]

    # Record AIS track point (in burst mode, only when ship moved, 10m elapsed, or boarding rollover)
    if ais.get("status") == "live" and (not burst_tick or ais_changed or stale_10m or rollover_needed):
        cur.execute(
            """INSERT INTO ais_track (collected_at, seen_at, lat, lon, sog, cog, heading, destination, eta, source)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (now_iso, ais.get("seen"), ais["lat"], ais["lon"], ais.get("sog"),
             ais.get("cog"), ais.get("heading"), ais.get("destination"), ais.get("eta"), ais.get("source"))
        )

    fast_reuse = bool(burst_tick and prev_pub is not None and not stale_10m)
    if fast_reuse:
        family_wx = prev_pub.get("family_conditions") or {}
        ship_wx = {
            "weather": (prev_pub.get("ship") or {}).get("weather"),
            "marine": (prev_pub.get("ship") or {}).get("marine"),
        }
        port_conditions = prev_pub.get("ports") or []
        buoys = prev_pub.get("buoys") or []
        undersea = prev_pub.get("undersea") or {}
        senses = prev_pub.get("senses") or {}
        storms = prev_pub.get("storms") or {}
        predictive_path = prev_pub.get("predictive_path") or []
        space_weather = prev_pub.get("space_weather") or {}
        radar = prev_pub.get("radar") or {}
        alerts = prev_pub.get("alerts") or []
        concerns = prev_pub.get("concerns") or []
        happening_now = prev_pub.get("happening_now") or []
        earthquakes_block = prev_pub.get("earthquakes") or {
            "total_corridor": 0, "max_mag": 0, "strongest": [], "nearest": [],
            "geometry": None, "daily": [], "all": [], "error": None,
        }
        quakes = earthquakes_block.get("all") or []
        if rollover_needed:
            fw = family_wx.get("weather") or {}
            fm = family_wx.get("marine") or {}
            cur.execute(
                """INSERT INTO snapshots (collected_at, trip_day, family_lat, family_lon, ship_lat, ship_lon,
                   temp_f, wave_ft, swell_period_s, wind_mph, pressure_hpa, quake_count, alert_count, payload_json)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    now_iso, active_day["day"], family_lat, family_lon, ship_lat, ship_lon,
                    fw.get("temperature_2m"), fm.get("wave_height"), fm.get("swell_wave_period"),
                    fw.get("wind_speed_10m"), fw.get("surface_pressure"), len(quakes), len(alerts), None,
                )
            )
        conn.commit()
    else:
        # Weather + Marine for family location & ship location
        family_wx = fetch_weather_and_marine(family_lat, family_lon, "America/Los_Angeles")
        ship_wx = fetch_weather_and_marine(ship_lat, ship_lon, "America/Los_Angeles")

        # Port weather snapshots
        port_conditions = []
        for pt in PORTS:
            pw = fetch_weather_and_marine(pt["lat"], pt["lon"], pt["tz"])
            port_conditions.append({
                **pt,
                "weather": pw.get("weather"),
                "marine": pw.get("marine"),
                "daily": pw.get("daily"),
            })

        buoys = fetch_buoys()
        undersea = fetch_undersea_and_tides()
        senses = fetch_senses()
        storms = fetch_storms_and_tsunami()
        predictive_path = fetch_predictive_path()
        space_weather = fetch_space_weather()
        radar = fetch_radar_meta()
        quakes, quake_err = fetch_earthquakes(family_lat, family_lon, ship_lat, ship_lon)
        alerts = fetch_nws_alerts(33.8553, -118.3907)  # Always monitor SoCal coastal alerts
        concerns = build_concerns(quakes, alerts, predictive_path, storms)
        happening_now = fetch_happening_now(active_day["news_query"])

        # Upsert earthquakes into SQLite (updating revised magnitudes/depths while preserving full history)
        for q in quakes:
            cur.execute(
                """INSERT INTO earthquakes (usgs_id, mag, place, event_time_ms, lat, lon, depth_km, url, tsunami, first_seen)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(usgs_id) DO UPDATE SET
                     mag=excluded.mag, place=excluded.place, depth_km=excluded.depth_km, tsunami=excluded.tsunami""",
                (q["id"], q["mag"], q["place"], q["time_ms"], q["lat"], q["lon"], q["depth_km"], q["url"], q["tsunami"], now_iso)
            )
        # Also persist full enriched quake archive JSON on disk so nothing is ever lost
        (DATA_DIR / "quakes_archive.json").write_text(
            json.dumps({"updated_at": now_iso, "count": len(quakes), "quakes": quakes}, indent=2),
            encoding="utf-8",
        )

        # Snapshot summary into SQLite
        fw = family_wx.get("weather") or {}
        fm = family_wx.get("marine") or {}
        cur.execute(
            """INSERT INTO snapshots (collected_at, trip_day, family_lat, family_lon, ship_lat, ship_lon,
               temp_f, wave_ft, swell_period_s, wind_mph, pressure_hpa, quake_count, alert_count, payload_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                now_iso, active_day["day"], family_lat, family_lon, ship_lat, ship_lon,
                fw.get("temperature_2m"), fm.get("wave_height"), fm.get("swell_wave_period"),
                fw.get("wind_speed_10m"), fw.get("surface_pressure"), len(quakes), len(alerts), None,
            )
        )
        conn.commit()

        # Daily seismic histogram (bucketed by PST UTC-8 voyage date, matching get_active_day)
        quake_by_day = {}
        for q in quakes:
            tms = q.get("time_ms")
            if tms:
                dkey = datetime.datetime.fromtimestamp((tms - 8 * 3600 * 1000) / 1000, tz=datetime.timezone.utc).strftime("%Y-%m-%d")
            else:
                dkey = (q.get("time_iso") or "")[:10]
            if not dkey:
                continue
            b = quake_by_day.setdefault(dkey, {"date": dkey, "count": 0, "max_mag": 0.0})
            b["count"] += 1
            if q["mag"] > b["max_mag"]:
                b["max_mag"] = q["mag"]
        seismic_daily = [quake_by_day[k] for k in sorted(quake_by_day.keys())]

        # Sort quakes: highlight closest/largest + compute Hotel vs Epicenter vs Port vs Planned Route geometry
        quakes_by_mag = sorted(quakes, key=lambda x: x["mag"], reverse=True)
        nearest_quakes = sorted(quakes, key=lambda x: x["dist_hotel_km"])
        mainshock = quakes_by_mag[0] if quakes_by_mag else None
        near_15 = [q for q in quakes if q["dist_hotel_km"] <= 15]
        near_30 = [q for q in quakes if q["dist_hotel_km"] <= 30]
        near_50 = [q for q in quakes if q["dist_hotel_km"] <= 50]
        seismic_geometry = None
        if mainshock:
            seismic_geometry = {
                "mainshock": mainshock,
                "hotel": {"name": "Holiday Inn Express Hermosa Beach", "lat": 33.8553, "lon": -118.3907},
                "port": {"name": "Port of LA World Cruise Center", "lat": 33.7490, "lon": -118.2775},
                "closest_route_pt": mainshock.get("closest_route_pt"),
                "within_15km_hotel": len(near_15),
                "within_30km_hotel": len(near_30),
                "within_50km_hotel": len(near_50),
                "hotel_swarm_list": sorted(near_30, key=lambda x: x["time_ms"] or 0, reverse=True),
            }
        earthquakes_block = {
            "total_corridor": len(quakes),
            "max_mag": quakes_by_mag[0]["mag"] if quakes_by_mag else 0,
            "strongest": quakes_by_mag[:20],
            "nearest": nearest_quakes[:20],
            "geometry": seismic_geometry,
            "daily": seismic_daily,
            "all": quakes,
            "error": quake_err,
        }

    # Read back history for dashboard charts & track breadcrumbs (time order, one row per collection time)
    ais_all = {}
    for r in cur.execute("SELECT collected_at, seen_at, lat, lon, sog, heading FROM ais_track ORDER BY collected_at ASC, id ASC").fetchall():
        ais_all[r[0]] = {"collected_at": r[0], "seen_at": r[1], "lat": r[2], "lon": r[3], "sog": r[4], "heading": r[5]}
    snaps_all = {}
    for r in cur.execute(
        "SELECT collected_at, trip_day, temp_f, wave_ft, swell_period_s, wind_mph, pressure_hpa, quake_count FROM snapshots ORDER BY collected_at ASC, id ASC"
    ).fetchall():
        snaps_all[r[0]] = {
            "collected_at": r[0], "trip_day": r[1], "temp_f": r[2], "wave_ft": r[3],
            "swell_period_s": r[4], "wind_mph": r[5], "pressure_hpa": r[6], "quake_count": r[7]
        }
    conn.close()

    ais_history = [p for k, p in ais_all.items() if k >= CRUISE_START_UTC]
    inbound_ais = [p for k, p in ais_all.items() if k < CRUISE_START_UTC]
    snapshot_history = [s for k, s in snaps_all.items() if k >= CRUISE_START_UTC]
    inbound_snaps = [s for k, s in snaps_all.items() if k < CRUISE_START_UTC]

    def frame_entry(cf):
        dst = WEB_CAM_FRAMES / cf.name
        if not dst.exists():
            dst.write_bytes(cf.read_bytes())
        tag = cf.stem.replace("encore_", "")
        label = f"{tag[:4]}-{tag[4:6]}-{tag[6:8]} {tag[9:11]}:{tag[11:13]} UTC" if len(tag) >= 13 else tag
        return {"file": f"./cam/frames/{cf.name}", "label": label}

    WEB_CAM_FRAMES.mkdir(parents=True, exist_ok=True)
    cam_frames = sorted([f for f in CAM_DIR.glob("encore_*.jpg")])
    cruise_frames = [f for f in cam_frames if f.stem.replace("encore_", "") >= CRUISE_START_TAG]
    inbound_frames = [f for f in cam_frames if f.stem.replace("encore_", "") < CRUISE_START_TAG]
    # Bow-cam timelapse for this cruise (rolling last 144 keeps sail-away burst + ~30h of 15-min frames)
    cam_timelapse = [frame_entry(cf) for cf in cruise_frames[-144:]]
    # Encore's previous sailing coming in to San Pedro, kept as its own short timelapse
    cam_timelapse_inbound = [frame_entry(cf) for cf in inbound_frames]

    payload = {
        "generated_at": now_iso,
        "site": "cruise.dlxstudios.ai",
        "trip": {
            "name": "Norwegian Encore · Mexican Riviera 10-Day Voyage",
            "start_date": "2026-11-27",
            "end_date": "2026-12-06",
            "total_days": 10,
            "active_day": active_day,
            "family_mode": family_mode,
            "family_coords": {"lat": family_lat, "lon": family_lon},
            "ship_to_family_km": haversine_km(family_lat, family_lon, ship_lat, ship_lon),
            "itinerary": ITINERARY,
            "route_waypoints": ROUTE_WAYPOINTS,
        },
        "ship": {
            **SHIP,
            "ais": ais,
            "bridge_cam": cam,
            "cam_frame_count": len(cruise_frames),
            "cam_timelapse": cam_timelapse,
            "cam_timelapse_inbound": cam_timelapse_inbound,
            "cruise_start_utc": CRUISE_START_UTC,
            "weather": ship_wx.get("weather"),
            "marine": ship_wx.get("marine"),
        },
        "cameras": [
            {
                "id": "encore-bow",
                "short": "Encore bow cam",
                "name": "Norwegian Encore · Bow cam",
                "location": "On the bridge, looking forward. The only public camera on Encore.",
                "day": "Whole trip",
                "type": "image",
                "src": "/cam/latest.jpg",
                "live_url": "https://www.ncl.com/shipcams/encorecam/fullsize.jpg",
                "page_url": "https://www.cruisingearth.com/ship-webcams/norwegian-cruise-line/norwegian-encore/",
                "notes": "NCL updates it about every 5 minutes. During sail-away we check every minute until Encore clears Angels Gate into open water, then keep one picture every 15 minutes for the rest of the voyage.",
            },
            {
                "id": "port-la-main",
                "short": "LA Main Channel",
                "name": "Port of LA · Main Channel camera",
                "location": "San Pedro, beside the Vincent Thomas Bridge (Port of Los Angeles / EarthCam)",
                "day": "Boarding & sail-away (Nov 29) · Coming home (Dec 6)",
                "type": "iframe",
                "src": "https://share.earthcam.net/public/tJ90CoLmq7TzrY396Yd88Lx5olcAdpf_G2QebkU-inY/port_of_los_angeles/camera_1_-_san_pedro",
                "page_url": "https://portoflosangeles.org/news/livestream",
                "alt_url": "https://www.earthcam.com/usa/california/losangeles/port/?cam=portofla",
                "notes": "The Port's own wide camera in the middle of the Main Channel. Every ship leaving the cruise berths sails right past it, so this is the one to watch from about 3:45 PM. It pans and zooms on its own. Live video from the Port's public EarthCam player.",
            },
            {
                "id": "port-la-wilmington",
                "short": "LA Wilmington",
                "name": "Port of LA · Wilmington camera",
                "location": "East Basin, Wilmington, the other side of the bridge (Port of Los Angeles / EarthCam)",
                "day": "Harbor view",
                "type": "external",
                "page_url": "https://portoflosangeles.org/news/livestream",
                "alt_url": "https://www.earthcam.com/usa/california/losangeles/port/?cam=portofla2",
                "notes": "The Port's second wide camera, looking across the inner harbor. Use the switch in the top-left corner of the Port's player to change cameras.",
            },
            {
                "id": "catalina-avalon",
                "short": "Catalina",
                "name": "Catalina Island · Avalon Harbor",
                "location": "Avalon, Santa Catalina Island (Catalina Express)",
                "day": "Along the way (Nov 29 dusk · Dec 6 pre-dawn)",
                "type": "external",
                "page_url": "https://catalinaexpress.com/live-webcam/",
                "alt_url": "https://www.youtube.com/watch?v=aeF-NdGAgB0",
                "notes": "Encore passes Catalina around dusk tonight, about 10 to 20 miles out, and again before dawn on the way home. The ship will be a far-off light at best; this is more about the view she is sailing past.",
            },
            {
                "id": "cabo-arch",
                "short": "Land's End",
                "name": "Cabo San Lucas · Land's End & the Arch",
                "location": "Cabo San Lucas, BCS, Mexico (Villa del Arco)",
                "day": "Cabo arrival (Tue Dec 1, late morning)",
                "type": "external",
                "page_url": "https://villadelarco.com/live-cam",
                "alt_url": "https://www.cabosanlucas.net/webcams",
                "notes": "Looks across the bay toward the Land's End rocks, the way Encore comes in to anchor on Tuesday morning.",
            },
            {
                "id": "cabo-medano",
                "short": "Cabo bay",
                "name": "Cabo San Lucas · Médano Beach & the bay",
                "location": "Cabo San Lucas, BCS, Mexico (WebcamsDeMexico)",
                "day": "Cabo (Tue Dec 1)",
                "type": "youtube",
                "youtube_id": "POijZWZ1qwc",
                "page_url": "https://www.youtube.com/watch?v=POijZWZ1qwc",
                "alt_url": "https://www.corazoncabo.com/beach-resort/webcam/",
                "notes": "Wide live view over the bay where cruise ships anchor and tender guests in. Backup: the Corazón rooftop cam, which also looks over the anchorage.",
            },
            {
                "id": "mazatlan-beach",
                "short": "Mazatlán",
                "name": "Mazatlán · Gaviotas Beach",
                "location": "Mazatlán, Sinaloa, Mexico (Hotel Playa Mazatlán)",
                "day": "Mazatlán (Wed Dec 2)",
                "type": "external",
                "page_url": "https://www.hotelplayamazatlan.com/en/webcam/",
                "alt_url": "https://www.cruisingearth.com/port-webcams/mexican-riviera/",
                "notes": "Two live views north and south along the Golden Zone beach. No public camera shows the cruise pier itself.",
            },
            {
                "id": "puerto-vallarta",
                "short": "Puerto Vallarta",
                "name": "Puerto Vallarta · Cruise terminal & bay",
                "location": "Marina Vallarta, Jalisco, Mexico (Marina Towers)",
                "day": "Puerto Vallarta (Thu Dec 3)",
                "type": "external",
                "page_url": "https://marinatowers.mx/en/live-cam/",
                "alt_url": "https://www.puertovallarta.net/gallery/puerto-vallarta-web-cams/",
                "notes": "Wide view over the cruise terminal and Banderas Bay, right where Encore docks.",
            },
        ],
        "family_conditions": family_wx,
        "ports": port_conditions,
        "buoys": buoys,
        "undersea": undersea,
        "senses": senses,
        "storms": storms,
        "space_weather": space_weather,
        "radar": radar,
        "predictive_path": predictive_path,
        "concerns": concerns,
        "alerts": alerts,
        "earthquakes": earthquakes_block,
        "happening_now": happening_now,
        "history": {
            "cruise_start_utc": CRUISE_START_UTC,
            "ais_track": ais_history,
            "snapshots": snapshot_history,
            "inbound": {
                "label": "Before boarding: Encore coming into San Pedro and her port morning",
                "ais_track": inbound_ais,
                "snapshots": inbound_snaps,
            },
        },
    }

    json_text = json.dumps(payload, indent=2)
    OUT_JSON.write_text(json_text, encoding="utf-8")
    if cam_bytes is not None:
        WEB_CAM_LATEST.write_bytes(cam_bytes)
        latest_bytes = cam_bytes
    else:
        latest_bytes = WEB_CAM_LATEST.read_bytes() if WEB_CAM_LATEST.exists() else None

    mode_tag = "BURST-FAST" if fast_reuse else ("BURST-FULL" if burst_tick else "OK")
    print(
        f"[{mode_tag}] {now_iso} | Day {active_day['day']}/10 | "
        f"AIS: {ais.get('lat')},{ais.get('lon')} ({ais.get('sog')} kn) | "
        f"Cam: {cam.get('status')} new={cam_is_new} ({cam.get('bytes', 0)}B) | "
        f"Quakes: {len(quakes)} (max M{payload['earthquakes']['max_mag']}) | "
        f"Alerts: {len(alerts)} | News: {len(happening_now)} | Saved -> {OUT_JSON}"
    )

    if "--publish" in sys.argv:
        publish_live_data(now_iso, json_text, latest_bytes)

    if (
        burst_tick
        and now_iso >= SAIL_AWAY_OPEN_WATER_EARLIEST_UTC
        and ais.get("status") == "live"
        and ais.get("lat") is not None
        and float(ais["lat"]) <= ANGELS_GATE_CLEAR_LAT
        and float(ais.get("sog") or 0.0) >= 4.0
        and (cam_is_new or float(ais["lat"]) <= 33.6750)
    ):
        SAIL_AWAY_DONE_PATH.write_text(
            json.dumps(
                {
                    "completed_at": now_iso,
                    "lat": ais["lat"],
                    "lon": ais.get("lon"),
                    "sog": ais.get("sog"),
                    "heading": ais.get("heading"),
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        print(
            f"[SAIL-AWAY COMPLETE] {now_iso} | Encore cleared Angels Gate into open water "
            f"({ais['lat']}, {ais.get('lon')} @ {ais.get('sog')} kn) — back to 15-min schedule."
        )


def publish_live_data(now_iso: str, json_text: str, latest_bytes: bytes | None):
    """Safely mirror latest data JSON + bow-cam frames into docs/ and push to GitHub Pages."""
    docs_data = ROOT / "docs" / "data"
    docs_cam = ROOT / "docs" / "cam"
    docs_frames = docs_cam / "frames"
    docs_data.mkdir(parents=True, exist_ok=True)
    docs_frames.mkdir(parents=True, exist_ok=True)

    try:
        git_sync()
    except Exception as e:
        print(f"[PULL WARN] {e}")

    OUT_JSON.write_text(json_text, encoding="utf-8")
    (docs_data / "voyage-data.json").write_text(json_text, encoding="utf-8")
    if latest_bytes is not None:
        WEB_CAM_LATEST.write_bytes(latest_bytes)
        (docs_cam / "latest.jpg").write_bytes(latest_bytes)
    for f in WEB_CAM_FRAMES.glob("encore_*.jpg"):
        dst = docs_frames / f.name
        if not dst.exists():
            shutil.copy2(f, dst)

    try:
        _git("add", "docs/data/voyage-data.json", "docs/cam", check=True)
        diff = _git("diff", "--cached", "--quiet")
        if diff.returncode != 0:
            _git("commit", "-m", f"data(auto): telemetry snapshot {now_iso} [skip netlify]", check=True)
            for attempt in range(3):
                push = _git("push", "origin", "main")
                if push.returncode == 0:
                    print(f"[PUBLISH OK] Synced live telemetry to GitHub Pages ({now_iso})")
                    break
                print(f"[PUSH RETRY {attempt + 1}] {push.stderr.strip()[:200]}")
                # Our snapshot is the newest: replay it on top of origin and let it win any data-file conflict.
                pull = _git("pull", "--rebase", "-X", "theirs", "origin", "main")
                if pull.returncode != 0:
                    _git("rebase", "--abort")
            else:
                print("[PUBLISH WARN] Push failed after retries; next run will resync.")
    except Exception as e:
        print(f"[PUBLISH WARN] {e}")


if __name__ == "__main__":
    if sys.stdout is None or sys.stderr is None:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        log_fh = open(DATA_DIR / "collector.log", "a", encoding="utf-8", buffering=1)
        if sys.stdout is None:
            sys.stdout = log_fh
        if sys.stderr is None:
            sys.stderr = log_fh
    run()
