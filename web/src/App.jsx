import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  Anchor,
  Camera,
  Compass,
  ExternalLink,
  MapPin,
  Newspaper,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Ship,
  Sparkles,
  Sun,
  Thermometer,
  Waves,
  Wind,
} from 'lucide-react';
import TacticalMap from './components/TacticalMap.jsx';
import TelemetryCharts from './components/TelemetryCharts.jsx';
import SwarmBoard from './components/SwarmBoard.jsx';
import BubbleBoard from './components/BubbleBoard.jsx';
import { DayPics, PicLightbox, useTripPics } from './components/TripPics.jsx';
import { hourLine, itineraryClock, portIdForDay, resolveActiveDay, youAreHereState } from './hourBand.js';
import { applyUsgsFeatures, swarmPulse, ageLabel, quakeZone, USGS_CORRIDOR_URL, USGS_LOCAL_URL } from './quake.js';

const WMO_MAP = {
  0: 'Clear Sky',
  1: 'Mainly Clear',
  2: 'Partly Cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime Fog',
  51: 'Light Drizzle',
  53: 'Drizzle',
  61: 'Light Rain',
  63: 'Rain',
  65: 'Heavy Rain',
  80: 'Rain Showers',
  95: 'Thunderstorm',
};

function degToCompass(deg) {
  if (deg == null) return '—';
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(deg / 22.5) % 16];
}

function fmtClock(date, timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

function fmtFrameStamp(raw, timeZone = 'America/Los_Angeles', tag = 'PST') {
  if (!raw) return 'Live';
  const normalized = String(raw).endsWith(' UTC')
    ? `${String(raw).slice(0, -4).replace(' ', 'T')}:00Z`
    : String(raw);
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return String(raw);
  const txt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
  return `${txt} ${tag}`;
}

function fmtCountdown(now) {
  const milestones = [
    { label: 'SAN PEDRO SAIL-AWAY', ts: Date.parse('2026-11-30T00:00:00Z') }, // Nov 29 16:00 PST
    { label: 'CABO SAN LUCAS ARRIVAL', ts: Date.parse('2026-12-01T18:00:00Z') },
    { label: 'MAZATLAN ARRIVAL', ts: Date.parse('2026-12-02T15:00:00Z') },
    { label: 'PUERTO VALLARTA ARRIVAL', ts: Date.parse('2026-12-03T14:00:00Z') },
    { label: 'LA RETURN ARRIVAL', ts: Date.parse('2026-12-06T15:00:00Z') },
  ];
  const next = milestones.find((m) => m.ts > now.getTime());
  if (!next) return { label: 'VOYAGE COMPLETE', text: 'HOME SAFE' };
  const diff = Math.max(0, Math.floor((next.ts - now.getTime()) / 1000));
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return {
    label: next.label,
    text: `${d > 0 ? `${d}d ` : ''}${pad(h)}:${pad(m)}:${pad(s)}`,
  };
}

// Keep these cuts in step with the stage media queries in styles.css.
// Fold8 cover is ~10:16, open landscape ~4:3, open portrait ~3:4. Flex mode is not on this phone.
const STAGE_QUERY = {
  hdtv: '(min-width: 1280px) and (min-aspect-ratio: 14/9) and (max-aspect-ratio: 12/5)',
  main: '(min-width: 780px) and (max-width: 1180px) and (min-aspect-ratio: 5/4) and (max-aspect-ratio: 7/4)',
  read: '(min-width: 620px) and (max-width: 860px) and (min-aspect-ratio: 5/8) and (max-aspect-ratio: 6/7)',
  cover: '(max-width: 540px) and (max-aspect-ratio: 9/10)',
};

function shortStamp(published) {
  const date = new Date(published);
  if (Number.isNaN(date.getTime())) return published;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
}

function readStage() {
  for (const [stage, query] of Object.entries(STAGE_QUERY)) {
    if (window.matchMedia(query).matches) return stage;
  }
  return '';
}

const STAGE_LABEL = {
  hdtv: '16:9',
  main: 'FOLD 4:3',
  read: 'FOLD 3:4',
  cover: 'FOLD 10:16',
};

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(new Date());
  const [wxTarget, setWxTarget] = useState('family'); // 'family' | 'ship'
  const [quakeSort, setQuakeSort] = useState('latest');
  const [selectedQuakeId, setSelectedQuakeId] = useState(null);
  const [layers, setLayers] = useState({
    route: true,
    quakes: true,
    buoys: true,
    swell: true,
    radar: true,
    nautical: true,
    pics: true,
  });
  const [basemap, setBasemap] = useState('street');
  const [focusTarget, setFocusTarget] = useState(null);
  const [activeCamId, setActiveCamId] = useState('encore-bow');
  const [selectedPortId, setSelectedPortId] = useState('hermosa');
  const [tlPlaying, setTlPlaying] = useState(false);
  const [tlScrubIndex, setTlScrubIndex] = useState(null);
  const [liveNote, setLiveNote] = useState('Collector snapshot loaded');
  const [liveSyncedAt, setLiveSyncedAt] = useState(0);
  const [stage, setStage] = useState('');
  const [hold, setHold] = useState(() => {
    try {
      return sessionStorage.getItem('dlx-hold') || 'portrait';
    } catch {
      return 'portrait';
    }
  });
  const [fullScreen, setFullScreen] = useState(false);
  const tripPics = useTripPics();
  const dataRef = useRef(null);
  dataRef.current = data;

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const lists = Object.values(STAGE_QUERY).map((query) => window.matchMedia(query));
    const apply = () => setStage(readStage());
    apply();
    lists.forEach((list) => list.addEventListener('change', apply));
    return () => lists.forEach((list) => list.removeEventListener('change', apply));
  }, []);

  useEffect(() => {
    const fold = stage === 'main' || stage === 'read' || stage === 'cover';
    if (fold) document.documentElement.dataset.hold = hold;
    else delete document.documentElement.dataset.hold;
  }, [hold, stage]);

  useEffect(() => {
    const sync = () => setFullScreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  async function toggleFullScreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* this browser refused fullscreen */
    }
  }

  async function chooseHold(next) {
    setHold(next);
    try {
      sessionStorage.setItem('dlx-hold', next);
    } catch {
      /* private mode */
    }
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    } catch {
      /* fullscreen is optional; the hold still applies on a Fold-sized window */
    }
    try {
      await screen.orientation?.lock(next);
    } catch {
      /* a desktop display will not rotate */
    }
  }

  const [tlScope, setTlScope] = useState('cruise'); // 'cruise' | 'inbound'
  const tlFrames =
    (tlScope === 'inbound' ? data?.ship?.cam_timelapse_inbound : data?.ship?.cam_timelapse) || [];

  useEffect(() => {
    const frames = tlFrames;
    if (!tlPlaying || frames.length <= 1) return undefined;
    const id = setInterval(() => {
      setTlScrubIndex((idx) => ((idx ?? 0) + 1) % frames.length);
    }, 900);
    return () => clearInterval(id);
  }, [tlPlaying, tlFrames.length]);

  const loadSnapshot = useCallback(async ({ onlyIfNewer = false } = {}) => {
    try {
      const res = await fetch(`./data/voyage-data.json?t=${Date.now()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const current = dataRef.current;
      if (onlyIfNewer && current && Date.parse(json.generated_at) <= Date.parse(current.generated_at)) {
        return null;
      }
      const normalized = applyUsgsFeatures(json, []);
      setData(normalized);
      setError(null);
      return normalized;
    } catch (err) {
      if (!dataRef.current) setError(err.message);
      return null;
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
    const id = setInterval(() => {
      if (!document.hidden) loadSnapshot({ onlyIfNewer: true });
    }, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [loadSnapshot]);

  useEffect(() => {
    let timer;
    let boot;
    let stop = false;

    async function pull() {
      if (!dataRef.current || document.hidden) return;
      try {
        const res = await fetch(USGS_LOCAL_URL);
        if (!res.ok) throw new Error(`USGS ${res.status}`);
        const json = await res.json();
        if (stop || !json.features) return;
        setData((current) => (current ? applyUsgsFeatures(current, json.features) : current));
        setLiveNote(`USGS update ${fmtClock(new Date(), 'America/Chicago')} CST`);
      } catch {
        if (!stop) setLiveNote('USGS sync delayed — hotel snapshot still on screen');
      }
    }

    boot = setInterval(() => {
      if (!dataRef.current) return;
      clearInterval(boot);
      pull();
      timer = setInterval(pull, 60000);
    }, 400);

    return () => {
      stop = true;
      clearInterval(boot);
      clearInterval(timer);
    };
  }, []);

  const resolvedDateKey = data ? resolveActiveDay(data.trip, now)?.date : null;
  const lastActiveDateRef = useRef(null);
  useEffect(() => {
    if (!data || !resolvedDateKey || lastActiveDateRef.current === resolvedDateKey) return;
    lastActiveDateRef.current = resolvedDateKey;
    const initHere = youAreHereState(data, new Date());
    setSelectedPortId(initHere.defaultPortId);
    if ((data.cameras || []).some((c) => c.id === initHere.defaultCamId)) {
      setActiveCamId(initHere.defaultCamId);
    }
    if (initHere.initialFocus) {
      setFocusTarget({ ...initHere.initialFocus, t: Date.now() });
    }
  }, [data, resolvedDateKey]);

  // Client-side live refresh of CORS-enabled public APIs (Open-Meteo, USGS, NWS, OpenWaters AIS)
  const refreshLiveFeeds = async ({ auto = false } = {}) => {
    if (!data) return;
    if (!auto) setRefreshing(true);
    try {
      const base = (await loadSnapshot()) || data;
      const syncHere = youAreHereState(base, new Date());
      const lat = syncHere.lat ?? base.trip.family_coords.lat;
      const lon = syncHere.lon ?? base.trip.family_coords.lon;
      const nwsPointUrl =
        lat >= 24
          ? `https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`
          : null;

      const [wxRes, marRes, qRes, alRes, aisRes] = await Promise.allSettled([
        fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America/Los_Angeles`
        ).then((r) => r.json()),
        fetch(
          `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon - 0.08}&current=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature&length_unit=imperial&timezone=America/Los_Angeles`
        ).then((r) => r.json()),
        fetch(USGS_CORRIDOR_URL).then((r) => r.json()),
        nwsPointUrl ? fetch(nwsPointUrl).then((r) => r.json()) : Promise.resolve(null),
        base.ship?.mmsi
          ? fetch(`https://ais.openwaters.io/v1/vessels/${base.ship.mmsi}`).then((r) => r.json())
          : Promise.resolve(null),
      ]);

      const next = structuredClone(base);
      if (aisRes.status === 'fulfilled' && aisRes.value?.geometry?.coordinates) {
        const [alon, alat] = aisRes.value.geometry.coordinates;
        const props = aisRes.value.properties || {};
        if (alat != null && alon != null) {
          next.ship.ais = {
            ...next.ship.ais,
            lat: Number(Number(alat).toFixed(5)),
            lon: Number(Number(alon).toFixed(5)),
            sog: props.sog ?? next.ship.ais?.sog,
            cog: props.cog ?? next.ship.ais?.cog,
            heading: props.heading ?? next.ship.ais?.heading,
            destination: props.destination ?? next.ship.ais?.destination,
            eta: props.eta ?? next.ship.ais?.eta,
            seen: props.seen ?? next.ship.ais?.seen,
            status: 'live',
          };
        }
      }
      if (wxRes.status === 'fulfilled' && wxRes.value?.current) {
        next.family_conditions.weather = wxRes.value.current;
      }
      if (marRes.status === 'fulfilled' && marRes.value?.current) {
        const mc = marRes.value.current;
        if (mc.sea_surface_temperature != null) {
          mc.sea_surface_temp_c = Number(mc.sea_surface_temperature.toFixed(1));
          mc.sea_surface_temp_f = Number(((mc.sea_surface_temperature * 9) / 5 + 32).toFixed(1));
        }
        next.family_conditions.marine = mc;
      }
      if (qRes.status === 'fulfilled' && qRes.value?.features) {
        next.earthquakes = applyUsgsFeatures(next, qRes.value.features).earthquakes;
      }
      if (alRes.status === 'fulfilled' && alRes.value?.features) {
        next.alerts = alRes.value.features.map((f) => ({
          id: f.properties?.id,
          event: f.properties?.event,
          severity: f.properties?.severity,
          urgency: f.properties?.urgency,
          headline: f.properties?.headline,
          expires: f.properties?.expires,
          area: f.properties?.areaDesc,
          sender: f.properties?.senderName,
        }));
      }

      setData(next);
      const gotLive =
        (aisRes.status === 'fulfilled' && aisRes.value?.geometry?.coordinates) ||
        (wxRes.status === 'fulfilled' && wxRes.value?.current);
      if (gotLive) setLiveSyncedAt(Date.now());
      setLiveNote(
        `${auto ? 'Auto' : 'Live'} browser sync at ${fmtClock(new Date(), 'America/Chicago')} CST`
      );
    } finally {
      setRefreshing(false);
    }
  };

  const refreshRef = useRef(refreshLiveFeeds);
  refreshRef.current = refreshLiveFeeds;
  const lastAutoSyncRef = useRef(0);
  useEffect(() => {
    const STALE_MS = 20 * 60 * 1000;
    const check = () => {
      const d = dataRef.current;
      if (!d || document.hidden) return;
      const snapAge = Date.now() - Date.parse(d.generated_at);
      if (snapAge > STALE_MS && Date.now() - lastAutoSyncRef.current > 10 * 60 * 1000) {
        lastAutoSyncRef.current = Date.now();
        refreshRef.current?.({ auto: true });
      }
    };
    const first = setTimeout(check, 4000);
    const id = setInterval(check, 60 * 1000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  if (error) {
    return (
      <div className="app-shell">
        <div className="card">
          <div className="card-title">Readings offline</div>
          <p>Could not load the voyage ({error}). Run collector/collect.py first.</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="app-shell">
        <div className="card">
          <div className="card-title">Loading the ship, weather, and map...</div>
        </div>
      </div>
    );
  }

  const activeDay = resolveActiveDay(data.trip, now);
  const ais = data.ship.ais || {};
  const here = youAreHereState(data, now);
  const wxObj = wxTarget === 'family' ? data.family_conditions?.weather : data.ship?.weather;
  const marObj = wxTarget === 'family' ? data.family_conditions?.marine : data.ship?.marine;
  const pulse = swarmPulse(data.earthquakes?.all || [], now.getTime());
  const shipClock = itineraryClock(data.trip.itinerary, activeDay);
  const liveAlerts = (data.alerts || []).filter((alert) => {
    if (!alert.expires) return true;
    const ends = Date.parse(alert.expires);
    return Number.isFinite(ends) && ends > now.getTime();
  });
  const expiredEvents = new Set(
    (data.alerts || [])
      .filter((alert) => alert.expires && Date.parse(alert.expires) <= now.getTime())
      .map((alert) => alert.event)
  );
  const liveConcerns = (data.concerns || []).filter((item) => !expiredEvents.has(item.title));
  const elevatedConcerns = liveConcerns.filter((item) => item.level === 'HIGH' || item.level === 'ELEVATED');
  const band = hourLine({
    now,
    days: data.trip.itinerary,
    active: activeDay,
    daily: data.family_conditions?.daily,
    alerts: liveAlerts,
    pulse,
    ais,
    current: data.senses?.current,
  });
  const foldHold = stage === 'main' || stage === 'read' || stage === 'cover';
  const quakeList =
    quakeSort === 'latest'
      ? data.earthquakes.geometry?.hotel_swarm_list || []
      : quakeSort === 'corridor'
        ? [...(data.earthquakes.all || [])].sort((a, b) => (b.time_ms || 0) - (a.time_ms || 0)).slice(0, 40)
        : quakeSort === 'strongest'
          ? data.earthquakes.strongest
          : data.earthquakes.nearest;

  function showBubble(day) {
    if (!day) return;
    setBasemap('street');
    setSelectedPortId(portIdForDay(day));
    if (day.phase === 'pre-cruise') {
      setLayers((l) => ({ ...l, quakes: true }));
      setFocusTarget({ type: 'swarm', t: Date.now() });
      return;
    }
    if (day.phase === 'embarkation' || day.phase === 'disembarkation') {
      setFocusTarget({ type: 'embark', t: Date.now() });
      return;
    }
    setFocusTarget({ type: 'place', lat: day.lat, lon: day.lon, t: Date.now() });
  }

  function focusQuake(q) {
    setSelectedQuakeId(q.id);
    setLayers((l) => ({ ...l, quakes: true }));
    setFocusTarget({ type: 'quake', id: q.id, lat: q.lat, lon: q.lon, t: Date.now() });
  }

  function focusPic(pic) {
    if (!pic || !Number.isFinite(pic.lat) || !Number.isFinite(pic.lon)) return;
    setLayers((l) => ({ ...l, pics: true }));
    setFocusTarget({ type: 'pic', id: pic.id, lat: pic.lat, lon: pic.lon, t: Date.now() });
    document.querySelector('.hero-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="app-shell">
      {/* Active Weather / Marine Alerts */}
      {liveAlerts.length > 0 && (
        <div className="alert-banner">
          <span className="alert-pill">
            <AlertTriangle size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            ACTIVE NWS ALERT
          </span>
          {liveAlerts.map((al, i) => (
            <span key={al.id || i}>
              <strong>{al.event}:</strong> {al.headline}
            </span>
          ))}
        </div>
      )}

      {/* Command Header */}
      <header className="cmd-header">
        <div className="brand-block">
          <div className="brand-kicker">
            CRUISE.DLXSTUDIOS.AI
            {STAGE_LABEL[stage] ? <span className="stage-tag">{STAGE_LABEL[stage]}</span> : null}
          </div>
          <h1>
            <span className={`status-dot${pulse.active ? ' alert' : ''}`} />
            Heather &amp; Dan
          </h1>
          <p className="brand-line">
            H&amp;D&apos;s live and projected stats, for the port stop and the day they choose.
          </p>
          <div className="brand-sub">
            <strong>Now:</strong> {activeDay.location}
            <span className="loc-est">
              {here.target === 'ship'
                ? 'Aboard Norwegian Encore · live AIS position'
                : 'Location estimated from the shared itinerary'}
            </span>
          </div>
        </div>

        <div className="header-clocks">
          {(() => {
            const snapMs = Date.parse(data.generated_at);
            const freshMs = Math.max(Number.isFinite(snapMs) ? snapMs : 0, liveSyncedAt || 0);
            const ageMin = Math.max(0, Math.floor((now.getTime() - freshMs) / 60000));
            const level = ageMin >= 60 ? 'stale' : ageMin >= 30 ? 'aging' : 'fresh';
            const ageText =
              ageMin < 1 ? 'just now' : ageMin < 60 ? `${ageMin} min ago` : `${Math.floor(ageMin / 60)} h ${ageMin % 60} min ago`;
            const viaLive = liveSyncedAt && liveSyncedAt > snapMs;
            return (
              <div
                className={`fresh-pill ${level}`}
                role="status"
                title={viaLive ? 'Pulled live by this browser from the ship tracker and weather services' : `Collector snapshot ${data.generated_at}`}
              >
                <span className="fresh-dot" />
                <span className="lbl">{viaLive ? 'LIVE IN BROWSER' : 'UPDATED'}</span>
                <span className="val">{ageText}</span>
              </div>
            );
          })()}
          {(() => {
            const cd = fmtCountdown(now);
            return (
              <div className="clock-box" style={{ borderColor: 'rgba(16,185,129,0.45)' }}>
                <span className="lbl" style={{ color: '#6ee7b7' }}>UNTIL · {cd.label}</span>
                <span className="val" style={{ color: '#10b981' }}>{cd.text}</span>
              </div>
            );
          })()}
          <div className="clock-box">
            <span className="lbl">SHIP / {shipClock.tag}</span>
            <span className="val">{fmtClock(now, shipClock.tz)}</span>
          </div>
          <div className="clock-box">
            <span className="lbl">HOME / WI (CST)</span>
            <span className="val">{fmtClock(now, 'America/Chicago')}</span>
          </div>
          <div className="day-badge">
            DAY {activeDay.day} / {data.trip.total_days}
          </div>
        </div>
        {band ? <p className="hour-band">{band}</p> : null}
        <div className="header-actions">
          <button className="btn" onClick={toggleFullScreen} title="Fill this Chrome window">
            {fullScreen ? 'EXIT FULL SCREEN' : 'FULL SCREEN'}
          </button>
          <button
            className={`btn${foldHold && hold === 'portrait' ? ' active' : ''}`}
            onClick={() => chooseHold('portrait')}
            title="Portrait. Preferred on the Fold."
          >
            PORTRAIT
          </button>
          <button
            className={`btn${foldHold && hold === 'landscape' ? ' active' : ''}`}
            onClick={() => chooseHold('landscape')}
            title="Landscape."
          >
            LANDSCAPE
          </button>
          <button className="btn" onClick={refreshLiveFeeds} disabled={refreshing}>
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'SYNCING...' : 'LIVE SYNC'}
          </button>
          <button className="btn" onClick={() => window.print()} title="Print or save the trip highlights">
            TRIP HIGHLIGHTS
          </button>
          <button
            className="btn"
            onClick={tripPics.openPicker}
            title="Add photos from this phone. The camera time on the file places them on the day."
          >
            <Camera size={14} /> TRIP PICS
          </button>
          <input
            ref={tripPics.inputRef}
            className="pic-input"
            type="file"
            accept="image/*"
            multiple
            onChange={tripPics.onFiles}
          />
        </div>
      </header>

      {/* Hero Grid: Tactical Map + Bridge Cam / Ship Vitals */}
      <section className="hero-grid">
        <div className="card">
          <div className="card-head">
            <div className="card-title">
              <Compass size={15} /> Around Heather &amp; Dan
            </div>
            <div className="map-controls">
              <button
                className={`mini-btn ${layers.route ? 'on' : ''}`}
                onClick={() => setLayers((l) => ({ ...l, route: !l.route }))}
              >
                Route
              </button>
              <button
                className={`mini-btn ${layers.quakes ? 'on' : ''}`}
                onClick={() => setLayers((l) => ({ ...l, quakes: !l.quakes }))}
              >
                Quakes ({data.earthquakes.total_corridor})
              </button>
              <button
                className={`mini-btn ${layers.buoys ? 'on' : ''}`}
                onClick={() => setLayers((l) => ({ ...l, buoys: !l.buoys }))}
              >
                Buoys &amp; DART
              </button>
              <button
                className={`mini-btn ${layers.swell ? 'on' : ''}`}
                onClick={() => setLayers((l) => ({ ...l, swell: !l.swell }))}
              >
                Swell Corridor
              </button>
              <button
                className={`mini-btn ${layers.radar ? 'on' : ''}`}
                onClick={() => setLayers((l) => ({ ...l, radar: !l.radar }))}
              >
                Live Radar
              </button>
              <button
                className={`mini-btn ${layers.nautical ? 'on' : ''}`}
                onClick={() => setLayers((l) => ({ ...l, nautical: !l.nautical }))}
              >
                Nautical
              </button>
              {tripPics.gpsPics.length > 0 && (
                <button
                  className={`mini-btn ${layers.pics ? 'on' : ''}`}
                  onClick={() => setLayers((l) => ({ ...l, pics: !l.pics }))}
                >
                  Trip Pics ({tripPics.gpsPics.length})
                </button>
              )}
              <button
                className={`mini-btn ${basemap === 'hybrid' ? 'on' : ''}`}
                onClick={() => setBasemap('hybrid')}
              >
                Hybrid
              </button>
              <button
                className={`mini-btn ${basemap === 'street' ? 'on' : ''}`}
                onClick={() => setBasemap('street')}
              >
                Street
              </button>
              <button
                className={`mini-btn ${basemap === 'dark' ? 'on' : ''}`}
                onClick={() => setBasemap('dark')}
              >
                Dark
              </button>
              <button
                className={`mini-btn ${basemap === 'ocean' ? 'on' : ''}`}
                onClick={() => setBasemap('ocean')}
              >
                Ocean
              </button>
              <button className="mini-btn" onClick={() => setFocusTarget({ type: 'swarm', t: Date.now() })}>
                Offshore quakes
              </button>
              <button className="mini-btn" onClick={() => setFocusTarget({ type: 'family', t: Date.now() })}>
                Focus Family
              </button>
              <button className="mini-btn" onClick={() => setFocusTarget({ type: 'ship', t: Date.now() })}>
                Focus Ship
              </button>
              <button className="mini-btn" onClick={() => setFocusTarget({ type: 'route', t: Date.now() })}>
                Full Route
              </button>
            </div>
          </div>
          <TacticalMap
            data={data}
            layers={layers}
            focusTarget={focusTarget}
            basemap={basemap}
            here={here}
            gpsPics={tripPics.gpsPics}
            onOpenPic={tripPics.openPic}
          />
        </div>

        {/* Vertical Map Icon Legend Rail */}
        <aside className="legend-rail" aria-label="Map Legend">
          <div className="card-title" style={{ fontSize: 11 }}>
            <MapPin size={13} /> Map Legend
          </div>
          <div className="legend-list">
            <div className="legend-item">
              <span className="leg-swatch">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="#10b981" stroke="#042f2e" strokeWidth="1.5">
                  <path d="M12 2L19 20L12 16L5 20L12 2Z" />
                </svg>
              </span>
              <div>Norwegian Encore<small>Live AIS Ship</small></div>
            </div>
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 16, height: 3, background: '#10b981', borderRadius: 2 }} />
              </span>
              <div>Her cruise so far<small>Since boarding · all aboard 3:00 PM Sun</small></div>
            </div>
            {(data.history?.inbound?.ais_track?.length || 0) > 1 ? (
              <div className="legend-item">
                <span className="leg-swatch">
                  <span style={{ width: 16, borderTop: '2px dotted #94a3b8' }} />
                </span>
                <div>Encore&apos;s arrival<small>Tracked Days 1–3, before boarding</small></div>
              </div>
            ) : null}
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 16, borderTop: '2px dashed #38bdf8' }} />
              </span>
              <div>Cruise Route<small>Scheduled Loop</small></div>
            </div>
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#f59e0b', border: '2px solid #fde68a' }} />
              </span>
              <div>Heather &amp; Dan<small>{here.sub}</small></div>
            </div>
            {tripPics.gpsPics.length > 0 ? (
              <div className="legend-item">
                <span className="leg-swatch">
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: '50%',
                      background: 'rgba(251,191,36,0.22)',
                      border: '1.5px solid #fbbf24',
                      display: 'inline-block',
                    }}
                  />
                </span>
                <div>
                  Trip Pic ({tripPics.gpsPics.length})
                  <small>On this phone · tap pin</small>
                </div>
              </div>
            ) : null}
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0ea5e9', border: '2px solid #38bdf8' }} />
              </span>
              <div>Port of Call<small>LA / MX Stops</small></div>
            </div>
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#14b8a6', border: '1.5px solid #2dd4bf' }} />
              </span>
              <div>NOAA Buoy<small>Wave &amp; SST</small></div>
            </div>
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#8b5cf6', border: '2px solid #c4b5fd' }} />
              </span>
              <div>DART Sensor<small>Undersea Tsunami</small></div>
            </div>
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: 'rgba(239,68,68,0.35)', border: '2px solid #ef4444' }} />
              </span>
              <div>Quake M4.0+<small>Larger</small></div>
            </div>
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 11, height: 11, borderRadius: '50%', background: 'rgba(245,158,11,0.3)', border: '1.5px solid #f59e0b' }} />
              </span>
              <div>Quake M3.0–3.9<small>Moderate</small></div>
            </div>
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'rgba(56,189,248,0.28)', border: '1.5px solid #38bdf8' }} />
              </span>
              <div>Quake M1.8–2.9<small>Minor</small></div>
            </div>
            {quakeZone(data.earthquakes?.all || []) ? (
              <div className="legend-item">
                <span className="leg-swatch">
                  <span style={{ width: 14, height: 14, borderRadius: '50%', border: '2px solid #ef4444', background: 'rgba(239,68,68,0.12)' }} />
                </span>
                <div>
                  Quake zone
                  <small>{quakeZone(data.earthquakes?.all || []).count} inside · USGS since Nov 27</small>
                </div>
              </div>
            ) : null}
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: 'rgba(239,68,68,0.18)', border: '2px dashed #ef4444' }} />
              </span>
              <div>Swell Node<small>Calm / Mod / Rough</small></div>
            </div>
            <div className="legend-item">
              <span className="leg-swatch">
                <span style={{ width: 14, height: 10, borderRadius: 3, background: 'linear-gradient(90deg,#38bdf8,#facc15,#ef4444)' }} />
              </span>
              <div>Live Radar<small>RainViewer Precip</small></div>
            </div>
          </div>
          <div className="card-meta" style={{ fontSize: 10, textAlign: 'center', borderTop: '1px solid var(--border)', paddingTop: 6 }}>
            Click any icon for details
          </div>
        </aside>

        <div className="card">
          <div className="card-head">
            <div className="card-title">
              <Camera size={15} /> Live Bridge Bow Cam &amp; AIS
            </div>
            <span className="card-meta">IMO {data.ship.imo} · MMSI {data.ship.mmsi}</span>
          </div>

          <div className="cam-frame hero-bow-cam">
            {(() => {
              const frames = tlFrames;
              const isLiveCam = tlScope === 'cruise' && !tlPlaying && tlScrubIndex == null;
              const safeIdx =
                tlScrubIndex == null
                  ? Math.max(0, frames.length - 1)
                  : Math.min(tlScrubIndex, Math.max(0, frames.length - 1));
              const activeFrame = !isLiveCam && frames.length > 0 ? frames[safeIdx] : null;
              const scopeLabel = tlScope === 'inbound' ? "ENCORE'S ARRIVAL" : 'TIMELAPSE';
              return (
                <>
                  <img
                    src={activeFrame ? activeFrame.file : `./cam/latest.jpg?t=${data.generated_at}`}
                    alt="View from Norwegian Encore's bridge, looking forward over the bow"
                    decoding="async"
                  />
                  <div className="cam-overlay">
                    <span className={`live-tag${isLiveCam ? '' : ' archive'}`}>
                      <Radio size={12} /> {isLiveCam ? '● LIVE BOW CAM' : tlPlaying ? scopeLabel : tlScope === 'inbound' ? "ENCORE'S ARRIVAL" : 'EARLIER FRAME'}
                    </span>
                    <span>
                      {activeFrame
                        ? `${fmtFrameStamp(activeFrame.label, shipClock.tz, shipClock.tag)} · ${safeIdx + 1}/${frames.length}`
                        : `${fmtFrameStamp(data.ship.bridge_cam?.captured_at ? `${data.ship.bridge_cam.captured_at.slice(0, 4)}-${data.ship.bridge_cam.captured_at.slice(4, 6)}-${data.ship.bridge_cam.captured_at.slice(6, 8)}T${data.ship.bridge_cam.captured_at.slice(9, 11)}:${data.ship.bridge_cam.captured_at.slice(11, 13)}:00Z` : data.generated_at, shipClock.tz, shipClock.tag)} · ${data.ship.cam_frame_count} since boarding`}
                    </span>
                  </div>
                </>
              );
            })()}
          </div>

          {(() => {
            const cruiseFrames = data.ship.cam_timelapse || [];
            const inboundFrames = data.ship.cam_timelapse_inbound || [];
            if (cruiseFrames.length <= 1 && inboundFrames.length <= 1) return null;
            const frames = tlFrames;
            const isLiveCam = tlScope === 'cruise' && !tlPlaying && tlScrubIndex == null;
            const canPlay = frames.length > 1;
            const sliderVal =
              tlScrubIndex == null ? Math.max(0, frames.length - 1) : Math.min(tlScrubIndex, frames.length - 1);
            const chooseScope = (scope) => {
              setTlPlaying(false);
              setTlScope(scope);
              setTlScrubIndex(scope === 'inbound' ? 0 : null);
            };
            return (
              <div className="tl-controls">
                <button
                  type="button"
                  className={`mini-btn ${isLiveCam ? 'on' : ''}`}
                  aria-pressed={isLiveCam}
                  onClick={() => chooseScope('cruise')}
                  title="Back to the newest bow-cam picture"
                >
                  ● Live
                </button>
                <button
                  type="button"
                  className={`mini-btn ${tlScope === 'cruise' && !isLiveCam ? 'on' : ''}`}
                  aria-pressed={tlScope === 'cruise' && !isLiveCam}
                  disabled={cruiseFrames.length <= 1}
                  onClick={() => {
                    setTlScope('cruise');
                    setTlScrubIndex(0);
                    setTlPlaying(true);
                  }}
                  title="Every 15-minute bow-cam picture since boarding"
                >
                  Since boarding ({cruiseFrames.length})
                </button>
                {inboundFrames.length > 1 && (
                  <button
                    type="button"
                    className={`mini-btn ${tlScope === 'inbound' ? 'on' : ''}`}
                    aria-pressed={tlScope === 'inbound'}
                    onClick={() => {
                      chooseScope('inbound');
                      setTlPlaying(true);
                    }}
                    title="Encore coming into San Pedro and her port morning, before boarding"
                  >
                    Encore&apos;s arrival ({inboundFrames.length})
                  </button>
                )}
                {canPlay && !isLiveCam && (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => {
                      if (tlPlaying) setTlPlaying(false);
                      else {
                        setTlScrubIndex((cur) => (cur == null || cur >= frames.length - 1 ? 0 : cur));
                        setTlPlaying(true);
                      }
                    }}
                    aria-label={tlPlaying ? 'Pause timelapse' : 'Play timelapse'}
                  >
                    {tlPlaying ? <Pause size={11} /> : <Play size={11} />}
                  </button>
                )}
                {canPlay && (
                  <input
                    type="range"
                    aria-label="Scrub through bow-cam pictures"
                    min={0}
                    max={frames.length - 1}
                    value={sliderVal}
                    onChange={(e) => {
                      const idx = Number(e.target.value);
                      setTlPlaying(false);
                      setTlScrubIndex(tlScope === 'cruise' && idx >= frames.length - 1 ? null : idx);
                    }}
                  />
                )}
              </div>
            );
          })()}

          <div className="vitals-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="vital-cell">
              <div className="k">Where she is</div>
              <div className="v">
                {ais.lat != null ? `${ais.lat.toFixed(2)}°N, ${Math.abs(ais.lon).toFixed(2)}°W` : '—'}
              </div>
              <div className="kpi-sub">
                {ais.sog ?? '—'} kn, heading {degToCompass(ais.heading ?? ais.cog)}
              </div>
            </div>
            <div className="vital-cell">
              <div className="k">Where she is bound</div>
              <div className="v">
                {ais.destination || 'Los Angeles'} · {ais.eta || 'Nov 29 AM'}
              </div>
              <div className="kpi-sub">
                {here.shipSubline}
              </div>
            </div>
          </div>

          <div className="link-row">
            <a className="ext-pill" href={data.ship.trackers.vesselfinder} target="_blank" rel="noreferrer">
              VesselFinder <ExternalLink size={10} />
            </a>
            <a className="ext-pill" href={data.ship.trackers.cruisemapper} target="_blank" rel="noreferrer">
              CruiseMapper <ExternalLink size={10} />
            </a>
            <a className="ext-pill" href={data.ship.trackers.cruisingearth_cam} target="_blank" rel="noreferrer">
              Cruising Earth Cam <ExternalLink size={10} />
            </a>
            <a className="ext-pill" href={data.ship.webcam_url} target="_blank" rel="noreferrer">
              Direct NCL Feed <ExternalLink size={10} />
            </a>
          </div>
        </div>
      </section>

      <section className="card voyage-log" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div className="card-title">
            <Ship size={15} /> 10-Day Voyage (Nov 27 – Dec 6, 2026)
          </div>
          <span className="card-meta">
            {(data.history?.inbound?.ais_track?.length || 0) + (data.history?.ais_track?.length || 0)} ship positions since Day 1 ({data.history?.ais_track?.length || 0} since boarding) · {(data.ship.cam_timelapse_inbound?.length || 0) + (data.ship.cam_frame_count || 0)} bow-cam pictures
          </span>
        </div>
        <p className="trip-pic-note">
          Trip pics stay on this phone. The time written by the camera is what matches a photo to the day.
          {tripPics.note ? ` ${tripPics.note}` : ''}
        </p>
        <div className="timeline-grid">
          {(data.trip.itinerary || []).map((d) => {
            const isActive = d.day === activeDay.day;
            const isPast = d.day < activeDay.day;
            const dayPics = tripPics.pics.filter((p) => p.dateKey === d.date);
            return (
              <div
                key={d.day}
                className={`day-card interactive ${isActive ? 'active' : isPast ? 'past' : ''}`}
                role="button"
                tabIndex={0}
                title={`Show Day ${d.day} on the map`}
                onClick={(e) => {
                  if (e.target.closest('.day-pics')) return;
                  showBubble(d);
                }}
                onKeyDown={(e) => {
                  if (e.target.closest('.day-pics')) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    showBubble(d);
                  }
                }}
              >
                <div className="day-num">
                  <span>DAY {d.day} · {d.date.slice(5)}</span>
                  <span>{isActive ? '● LIVE' : isPast ? 'DONE' : d.phase.toUpperCase()}</span>
                </div>
                <div className="day-title">{d.title}</div>
                <div className="day-sub">{d.port_time}</div>
                <DayPics
                  pics={dayPics}
                  onRemove={tripPics.removePic}
                  onOpen={tripPics.openPic}
                  onFocusMap={focusPic}
                />
              </div>
            );
          })}
        </div>
        {tripPics.pics.some((p) => !(data.trip.itinerary || []).some((d) => d.date === p.dateKey)) && (
          <div className="day-card">
            <div className="day-title">Outside the voyage dates</div>
            <DayPics
              pics={tripPics.pics.filter((p) => !(data.trip.itinerary || []).some((d) => d.date === p.dateKey))}
              onRemove={tripPics.removePic}
              onOpen={tripPics.openPic}
              onFocusMap={focusPic}
            />
          </div>
        )}
      </section>

      <BubbleBoard data={data} pulse={pulse} now={now} onShow={showBubble}>
        <div className="card story-news">
          <div className="card-head">
            <div className="card-title">
              <Newspaper size={15} /> Happening Now
            </div>
            <span className="card-meta">{activeDay.location}</span>
          </div>

          <div className="scroll-list news-list">
            {(() => {
              const rawItems = data.happening_now || [];
              const withTs = rawItems.map((item) => {
                const ts = item.published ? Date.parse(item.published) : NaN;
                const cleanTitle =
                  item.source && item.title?.endsWith(` - ${item.source}`)
                    ? item.title.slice(0, -(` - ${item.source}`.length))
                    : item.title;
                return { ...item, cleanTitle, ts: Number.isFinite(ts) ? ts : 0 };
              });
              const sorted = [...withTs].sort((a, b) => b.ts - a.ts);
              const cutoff = now.getTime() - 14 * 86400 * 1000;
              const fresh = sorted.filter((i) => !i.ts || i.ts >= cutoff);
              const list = fresh.length >= 3 ? fresh : sorted;
              return list.map((item, idx) => (
                <div className="news-row" key={idx}>
                  <a className="news-title" href={item.link || '#'} target="_blank" rel="noreferrer" title={item.cleanTitle}>
                    {item.cleanTitle}
                  </a>
                  <div className="news-meta">
                    {item.source || 'Wire'}
                    {item.published ? ` · ${shortStamp(item.published)}` : ''}
                  </div>
                </div>
              ));
            })()}
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            <div className="kpi-label" style={{ marginBottom: 7 }}>
              <Sparkles size={12} /> Social Pulse &amp; Nov 29 Sailing Roll Calls (#NorwegianEncore)
            </div>
            <div className="link-row">
              <a
                className="ext-pill"
                href="https://x.com/search?q=%23NorwegianEncore%20OR%20%22Norwegian%20Encore%22&src=typed_query&f=live"
                target="_blank"
                rel="noreferrer"
              >
                X / Live #NorwegianEncore ↗
              </a>
              <a
                className="ext-pill"
                href="https://www.tiktok.com/tag/norwegianencore"
                target="_blank"
                rel="noreferrer"
              >
                TikTok #NorwegianEncore ↗
              </a>
              <a
                className="ext-pill"
                href="https://www.instagram.com/explore/tags/norwegianencore/"
                target="_blank"
                rel="noreferrer"
              >
                Instagram #NorwegianEncore ↗
              </a>
              <a
                className="ext-pill"
                href="https://www.youtube.com/results?search_query=%22Norwegian+Encore%22+Mexican+Riviera&sp=CAI%253D"
                target="_blank"
                rel="noreferrer"
              >
                YouTube Latest Clips ↗
              </a>
              <a
                className="ext-pill"
                href="https://www.facebook.com/search/groups/?q=Norwegian%20Encore%20November%2029%202026"
                target="_blank"
                rel="noreferrer"
              >
                FB Nov 29 Roll Call ↗
              </a>
              <a
                className="ext-pill"
                href="https://boards.cruisecritic.com/forum/836-norwegian-encore-roll-calls"
                target="_blank"
                rel="noreferrer"
              >
                Cruise Critic Roll Calls ↗
              </a>
              <a
                className="ext-pill"
                href="https://www.cruiseshiptracking.com/roll-calls/04b9355b-d1a7-46d5-912d-9fcccfc6e6b5"
                target="_blank"
                rel="noreferrer"
              >
                Nov 29 Sailing Hub ↗
              </a>
            </div>
          </div>
        </div>
      </BubbleBoard>

      {/* Predictive Cruise Path & Storm Outlook */}
      {data.predictive_path?.length > 0 && (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <div className="card-title">
              <Wind size={15} /> Voyage Path · Ship and Weather
            </div>
            <span className="card-meta">
              NHC East Pacific: {data.storms?.nhc_epac?.[0]?.title?.slice(0, 65) || 'Monitoring'}
            </span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="buoy-table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Leg / Scheduled Position</th>
                  <th>High / Low</th>
                  <th>Max Waves</th>
                  <th>Peak Wind / Gusts</th>
                  <th>Rain %</th>
                  <th>On the water</th>
                </tr>
              </thead>
              <tbody>
                {data.predictive_path.map((leg) => {
                  const isTodayLeg = leg.date === activeDay.date;
                  const isPastLeg = leg.date < activeDay.date;
                  const itinDay = (data.trip.itinerary || []).find((d) => d.day === leg.day);
                  return (
                    <tr
                      key={leg.day}
                      className={`leg-row${isTodayLeg ? ' active-leg' : isPastLeg ? ' past-leg' : ''}`}
                      onClick={() => {
                        setLayers((l) => ({ ...l, swell: true }));
                        if (itinDay) showBubble(itinDay);
                        else setFocusTarget({ type: 'place', lat: leg.lat, lon: leg.lon, t: Date.now() });
                        document.querySelector('.hero-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      title={`Focus Day ${leg.day} on the map`}
                    >
                      <td>
                        <strong>Day {leg.day}</strong> ({leg.date.slice(5)})
                        {isTodayLeg ? <span className="leg-live-dot"> ● LIVE</span> : null}
                      </td>
                      <td>{leg.title}</td>
                      <td>
                        {leg.temp_max_f != null ? `${Math.round(leg.temp_max_f)}° / ${Math.round(leg.temp_min_f)}°F` : '—'}
                      </td>
                      <td>
                        {leg.wave_max_ft != null ? `${leg.wave_max_ft.toFixed(0)} ft` : '—'}
                      </td>
                      <td>
                        {leg.wind_max_mph != null ? `${Math.round(leg.wind_max_mph)} / ${Math.round(leg.gust_max_mph)} mph` : '—'}
                      </td>
                      <td>{leg.precip_prob != null ? `${leg.precip_prob}%` : '—'}</td>
                      <td>
                        <span
                          className="ext-pill"
                          style={{
                            color:
                              leg.sea_rating === 'ROUGH'
                                ? '#fca5a5'
                                : leg.sea_rating === 'MODERATE'
                                ? '#fcd34d'
                                : '#6ee7b7',
                          }}
                        >
                          {leg.sea_rating === 'ROUGH' ? 'Rough water' : leg.sea_rating === 'MODERATE' ? 'A little motion' : 'Easy water'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* All 5 Key Stops Weather & Sea Strip (Interactive Port Dossier) */}
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div className="card-title">
            <MapPin size={15} /> Port Highlights (Click Any Stop)
          </div>
          <span className="card-meta">Hermosa Beach → LA → Cabo → Mazatlán → Puerto Vallarta</span>
        </div>
        <div className="port-grid">
          {(data.ports || []).map((pt) => {
            const isSel = pt.id === selectedPortId;
            return (
              <div
                className="port-card"
                key={pt.id}
                onClick={() => setSelectedPortId(pt.id)}
                style={{
                  cursor: 'pointer',
                  borderColor: isSel ? '#38bdf8' : undefined,
                  background: isSel ? 'rgba(56,189,248,0.12)' : undefined,
                }}
              >
                <div className="port-name">{pt.name}</div>
                <div className="port-day">{pt.day}</div>
                <div className="port-stats">
                  <span className="port-temp">
                    {pt.weather?.temperature_2m != null ? `${Math.round(pt.weather.temperature_2m)}°F` : '—'}
                  </span>
                  <span className="card-meta">
                    Waves {pt.marine?.wave_height != null ? `${pt.marine.wave_height.toFixed(1)} ft` : '—'}
                  </span>
                </div>
                <div className="kpi-sub">
                  Water {pt.marine?.sea_surface_temp_f ?? '—'}°F · Wind {pt.weather?.wind_speed_10m?.toFixed(0) ?? '—'} mph
                </div>
              </div>
            );
          })}
        </div>

        {(() => {
          const pt = (data.ports || []).find((p) => p.id === selectedPortId) || data.ports?.[0];
          const d = pt?.daily;
          if (!pt || !d?.time?.length) return null;
          return (
            <div
              style={{
                background: 'rgba(5,10,20,0.6)',
                border: '1px solid rgba(56,189,248,0.22)',
                borderRadius: 10,
                padding: '12px 14px',
              }}
            >
              <div className="card-head" style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  <Sun size={13} style={{ verticalAlign: '-2px', marginRight: 6, color: '#f59e0b' }} />
                  {pt.name} — 5-Day Port Forecast &amp; Solar Window
                </div>
                <span className="card-meta">
                  Local Time: {fmtClock(now, pt.tz || 'America/Los_Angeles')} · Sunrise {d.sunrise?.[0]?.slice(11)} · Sunset {d.sunset?.[0]?.slice(11)}
                </span>
              </div>
              <div className="port-grid" style={{ marginBottom: 0 }}>
                {d.time.map((dt, idx) => (
                  <div className="vital-cell" key={dt}>
                    <div className="k">{dt.slice(5)}</div>
                    <div className="v" style={{ fontSize: 13 }}>
                      {Math.round(d.temperature_2m_max?.[idx] ?? 0)}° / {Math.round(d.temperature_2m_min?.[idx] ?? 0)}°F
                    </div>
                    <div className="kpi-sub">
                      UV {d.uv_index_max?.[idx]?.toFixed(1) ?? '—'} · Rain {d.precipitation_probability_max?.[idx] ?? 0}%
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </section>

      <section className="card story-now" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div className="card-title">
            <Waves size={15} /> Right now
          </div>
          <div className="map-controls">
            <button
              className={`mini-btn ${wxTarget === 'family' ? 'on' : ''}`}
              onClick={() => setWxTarget('family')}
            >
              <MapPin size={11} style={{ verticalAlign: '-1px', marginRight: 4 }} />
              With them ({activeDay.day <= 2 ? 'Hermosa Beach' : 'Onboard'})
            </button>
            <button
              className={`mini-btn ${wxTarget === 'ship' ? 'on' : ''}`}
              onClick={() => setWxTarget('ship')}
            >
              <Ship size={11} style={{ verticalAlign: '-1px', marginRight: 4 }} />
              At the ship
            </button>
          </div>
        </div>
        <div className="story-pair">
          <div className="kpi-card">
            <div className="kpi-label"><Thermometer size={12} /> The air</div>
            <div className="kpi-val">{wxObj?.temperature_2m != null ? `${Math.round(wxObj.temperature_2m)}°F` : '—'}</div>
            <div className="kpi-sub">
              Feels {wxObj?.apparent_temperature != null ? `${Math.round(wxObj.apparent_temperature)}°` : '—'}. {WMO_MAP[wxObj?.weather_code] || 'Coastal'}. Wind {wxObj?.wind_speed_10m != null ? `${Math.round(wxObj.wind_speed_10m)} mph` : '—'} from the {degToCompass(wxObj?.wind_direction_10m)}.
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Waves size={12} /> The water</div>
            <div className="kpi-val">{marObj?.wave_height != null ? `${marObj.wave_height.toFixed(0)} ft` : '—'}</div>
            <div className="kpi-sub">
              Water {marObj?.sea_surface_temp_f != null ? `${Math.round(marObj.sea_surface_temp_f)}°F` : '—'}.
            </div>
          </div>
        </div>
        <details className="saved-readings">
          <summary>Saved readings</summary>
          <p>Kept with the voyage record, for telling this hour another way later.</p>
          <ul>
            <li>Gusts {wxObj?.wind_gusts_10m?.toFixed(0) ?? '—'} mph</li>
            <li>Humidity {wxObj?.relative_humidity_2m ?? '—'}%</li>
            <li>Air pressure {wxObj?.surface_pressure?.toFixed(0) ?? '—'} hPa</li>
            <li>Longer waves {marObj?.swell_wave_height?.toFixed(1) ?? '—'} ft every {marObj?.swell_wave_period?.toFixed(0) ?? '—'} seconds, from {degToCompass(marObj?.wave_direction)} ({marObj?.wave_direction ?? '—'}°)</li>
            <li>Water {marObj?.sea_surface_temp_c ?? '—'}°C</li>
            {wxTarget === 'family' && data.senses?.air ? (
              <li>Air quality {data.senses.air.category} ({data.senses.air.us_aqi}), fine particles {data.senses.air.pm2_5 ?? '—'}</li>
            ) : null}
            {data.space_weather?.kp != null ? (
              <li>Geomagnetic Kp {data.space_weather.kp.toFixed(1)} · {data.space_weather.scale}</li>
            ) : null}
          </ul>
        </details>
      </section>

      {/* Live Ship & Port Cams Matrix */}
      {data.cameras?.length > 0 && (() => {
        const currentCam = data.cameras.find((c) => c.id === activeCamId) || data.cameras[0];
        return (
          <section className="card cam-wall-section" style={{ marginBottom: 16 }}>
            <div className="card-head">
              <div className="card-title">
                <Camera size={15} /> Cameras along the way ({data.cameras.length})
              </div>
              <div className="map-controls">
                {data.cameras.map((cam) => (
                  <button
                    key={cam.id}
                    className={`mini-btn ${currentCam.id === cam.id ? 'on' : ''}`}
                    onClick={() => setActiveCamId(cam.id)}
                  >
                    {cam.short || cam.name.split('·')[0].trim()}
                  </button>
                ))}
              </div>
            </div>

            <div className="split-grid" style={{ marginBottom: 0 }}>
              <div className="cam-frame" style={{ aspectRatio: '16 / 9' }}>
                {currentCam.type === 'image' && (
                  <img
                    src={`.${currentCam.src}?t=${data.generated_at}`}
                    alt={currentCam.name}
                  />
                )}
                {currentCam.type === 'live_image' && (
                  <img
                    src={`${currentCam.src}?t=${Math.floor(now.getTime() / 30000)}`}
                    alt={currentCam.name}
                  />
                )}
                {currentCam.type === 'youtube' && (
                  <iframe
                    src={`https://www.youtube.com/embed/${currentCam.youtube_id}?autoplay=0&mute=1&rel=0`}
                    title={currentCam.name}
                    style={{ width: '100%', height: '100%', border: 0 }}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                )}
                {currentCam.type === 'iframe' && (
                  <iframe
                    src={currentCam.src}
                    title={currentCam.name}
                    style={{ width: '100%', height: '100%', border: 0 }}
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                )}
                {currentCam.type === 'external' && (
                  <div
                    style={{
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 20,
                      textAlign: 'center',
                      gap: 10,
                    }}
                  >
                    <Camera size={28} color="#38bdf8" />
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{currentCam.name}</div>
                    <div style={{ fontSize: 12, color: '#8da2bf', maxWidth: 420 }}>{currentCam.notes}</div>
                    <div className="link-row" style={{ justifyContent: 'center' }}>
                      <a className="btn active" href={currentCam.page_url} target="_blank" rel="noreferrer">
                        Open the live camera <ExternalLink size={12} />
                      </a>
                      {currentCam.alt_url && (
                        <a className="btn" href={currentCam.alt_url} target="_blank" rel="noreferrer">
                          Other view <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="scroll-list" style={{ maxHeight: 330 }}>
                {data.cameras.map((cam) => (
                  <div
                    key={cam.id}
                    className="news-row"
                    style={{
                      cursor: 'pointer',
                      borderColor: currentCam.id === cam.id ? '#38bdf8' : undefined,
                      background: currentCam.id === cam.id ? 'rgba(56,189,248,0.12)' : undefined,
                    }}
                    onClick={() => setActiveCamId(cam.id)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>{cam.name}</strong>
                      <span className="card-meta">{cam.day}</span>
                    </div>
                    <div className="news-meta">{cam.location} — {cam.notes}</div>
                    <div className="link-row">
                      <a
                        className="ext-pill"
                        href={cam.page_url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Direct Link <ExternalLink size={10} />
                      </a>
                      {cam.alt_url && (
                        <a
                          className="ext-pill"
                          href={cam.alt_url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          EarthCam / Alt <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Unusual Activity of Concern Radar */}
      {elevatedConcerns.length > 0 ? (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <div className="card-title">
              <AlertTriangle size={15} /> Unusual activity and hazards
            </div>
            <span className="card-meta">USGS DYFI/ShakeAlert · NWS · NHC · PTWC · Sea State</span>
          </div>
          <div className="split-grid" style={{ marginBottom: 0 }}>
            {elevatedConcerns.map((c, idx) => (
              <div
                key={idx}
                className="news-row"
                style={{
                  borderColor:
                    c.level === 'HIGH'
                      ? 'rgba(239,68,68,0.6)'
                      : 'rgba(245,158,11,0.55)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>{c.title}</strong>
                  <span
                    className="alert-pill"
                    style={{
                      background: c.level === 'HIGH' ? '#ef4444' : '#f59e0b',
                      color: '#040811',
                    }}
                  >
                    {c.level} · {c.category === 'SEISMIC SWARM' ? 'OFFSHORE QUAKES' : c.category}
                  </span>
                </div>
                <div className="news-meta">{c.detail}</div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div className="hazard-quiet" role="status">
          <span className="hazard-dot" />
          <strong>Corridor clear</strong>
          <span>No active marine, tropical, or tsunami warnings · Monitoring USGS, NWS, NHC &amp; PTWC</span>
        </div>
      )}

      {/* Collapsible Ocean Buoys, Tides & Undersea Tsunami Reference Drawer */}
      {(() => {
        const leadBuoy = (data.buoys || []).find((b) => b.wave_ft != null);
        const leadTide = (data.undersea?.coops_tides || []).find((t) => t.water_level_ft != null);
        const darts = data.undersea?.dart_undersea || [];
        const liveDarts = darts.filter((d) => d.status === 'live').length;
        const tsunamiAlert = liveAlerts.some((a) => /tsunami/i.test(`${a.event} ${a.headline}`));
        return (
          <details className="card sensor-drawer" style={{ marginBottom: 16 }}>
            <summary className="sensor-summary">
              <span className="card-title">
                <Anchor size={15} /> Ocean Buoys, Tides &amp; Undersea Sensors
              </span>
              <span className="sensor-pills">
                {leadBuoy ? (
                  <span className="ext-pill">
                    #{leadBuoy.id} {leadBuoy.wave_ft} ft · {leadBuoy.water_temp_f ?? '—'}°F
                  </span>
                ) : null}
                {leadTide ? (
                  <span className="ext-pill">
                    {leadTide.name.split(',')[0]} {leadTide.water_level_ft.toFixed(1)} ft MLLW
                  </span>
                ) : null}
                {darts.length > 0 ? (
                  <span className="ext-pill">
                    {liveDarts}/{darts.length} DART live · {tsunamiAlert ? 'Tsunami alert' : 'Tsunami clear'}
                  </span>
                ) : null}
                <span className="sensor-toggle-hint">Stations</span>
              </span>
            </summary>

            <div className="sensor-drawer-body">
              <div style={{ overflowX: 'auto' }}>
                <div className="kpi-label" style={{ marginBottom: 8 }}>
                  <Anchor size={12} /> NOAA NDBC Coastal Buoy Array (SoCal Coast)
                </div>
                <table className="buoy-table">
                  <thead>
                    <tr>
                      <th>Station</th>
                      <th>Location</th>
                      <th>Wave Height</th>
                      <th>Time between waves</th>
                      <th>From</th>
                      <th>Water Temp</th>
                      <th>Observed (UTC)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.buoys || []).map((b) => (
                      <tr key={b.id}>
                        <td><strong>#{b.id}</strong></td>
                        <td>{b.name}</td>
                        <td>{b.wave_ft != null ? `${b.wave_ft} ft` : '—'}</td>
                        <td>{b.dominant_period_s != null ? `${b.dominant_period_s} s` : '—'}</td>
                        <td>{b.mean_wave_dir != null ? `${b.mean_wave_dir}° (${degToCompass(b.mean_wave_dir)})` : '—'}</td>
                        <td>{b.water_temp_f != null ? `${b.water_temp_f}°F` : '—'}</td>
                        <td>{b.observed_utc || b.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {data.undersea && (
                <div className="split-grid" style={{ marginBottom: 0 }}>
                  <div className="sensor-subcard">
                    <div className="card-head" style={{ marginBottom: 8 }}>
                      <div className="kpi-label">
                        <Radio size={12} /> NOAA DART Undersea Tsunami Sensors
                      </div>
                      <span className="card-meta">Deep-Ocean Bottom Pressure</span>
                    </div>
                    <div className="scroll-list">
                      {(data.undersea.dart_undersea || []).map((d) => (
                        <div className="news-row" key={d.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <strong style={{ fontSize: 13 }}>{d.name}</strong>
                            <span className="ext-pill">{d.status}</span>
                          </div>
                          <div className="news-meta">
                            Seafloor depth {d.depth_m}m · {d.water_col_m ? `Col: ${d.water_col_m}m (${d.observed_utc})` : 'NOAA status tracked'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="sensor-subcard">
                    <div className="card-head" style={{ marginBottom: 8 }}>
                      <div className="kpi-label">
                        <Waves size={12} /> NOAA CO-OPS Tide &amp; Tsunami Center
                      </div>
                      <span className="card-meta">Live Water Level (MLLW) + PTWC</span>
                    </div>
                    <div className="scroll-list">
                      {(data.undersea.coops_tides || []).map((t) => (
                        <div className="news-row" key={t.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <strong style={{ fontSize: 13 }}>{t.name} (#{t.id})</strong>
                            <span className="ext-pill">
                              {t.water_level_ft != null ? `${t.water_level_ft.toFixed(2)} ft MLLW` : t.status}
                            </span>
                          </div>
                          <div className="news-meta">Observed: {t.observed_utc || '—'} UTC</div>
                        </div>
                      ))}
                      {(data.storms?.tsunami_ptwc || []).slice(0, 2).map((ts, i) => (
                        <div className="news-row" key={i}>
                          <strong style={{ fontSize: 12, color: '#38bdf8' }}>PTWC: {ts.title}</strong>
                          <div className="news-meta">{ts.updated}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </details>
        );
      })()}

      {/* Telemetry Trends & SQLite Analytics */}
      <TelemetryCharts data={data} />

      <section className="quake-group" aria-label="Offshore quakes">
        <SwarmBoard
          pulse={pulse}
          now={now}
          liveNote={liveNote}
          compact
          selectedId={selectedQuakeId}
          onSelect={focusQuake}
        />
      <section style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card-head">
            <div className="card-title">
              <Activity size={15} /> Recent quakes near the hotel
            </div>
            <div className="map-controls">
              <button
                className={`mini-btn ${quakeSort === 'latest' ? 'on' : ''}`}
                onClick={() => setQuakeSort('latest')}
              >
                Latest ({data.earthquakes.geometry?.within_30km_hotel ?? 0})
              </button>
              <button
                className={`mini-btn ${quakeSort === 'strongest' ? 'on' : ''}`}
                onClick={() => setQuakeSort('strongest')}
              >
                Strongest
              </button>
              <button
                className={`mini-btn ${quakeSort === 'nearest' ? 'on' : ''}`}
                onClick={() => setQuakeSort('nearest')}
              >
                Closest to Hotel
              </button>
              <button
                className={`mini-btn ${quakeSort === 'corridor' ? 'on' : ''}`}
                onClick={() => setQuakeSort('corridor')}
              >
                Full Corridor
              </button>
            </div>
          </div>

          {data.earthquakes.geometry?.mainshock && (() => {
            const g = data.earthquakes.geometry;
            const ms = g.mainshock;
            return (
              <div className="vitals-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                <div className="vital-cell" style={{ borderColor: 'rgba(239,68,68,0.45)' }}>
                  <div className="k">M{ms.mag.toFixed(1)} ↔ Hotel</div>
                  <div className="v" style={{ color: '#fca5a5' }}>{ms.dist_hotel_mi} mi</div>
                  <div className="kpi-sub">{ms.dist_hotel_km} km · {ms.bearing_from_hotel}</div>
                </div>
                <div className="vital-cell" style={{ borderColor: 'rgba(245,158,11,0.45)' }}>
                  <div className="k">M{ms.mag.toFixed(1)} ↔ Port LA</div>
                  <div className="v" style={{ color: '#fcd34d' }}>{ms.dist_port_mi} mi</div>
                  <div className="kpi-sub">{ms.dist_port_km} km to San Pedro</div>
                </div>
                <div className="vital-cell" style={{ borderColor: 'rgba(56,189,248,0.45)' }}>
                  <div className="k">M{ms.mag.toFixed(1)} ↔ Route</div>
                  <div className="v" style={{ color: '#38bdf8' }}>{ms.dist_route_mi} mi</div>
                  <div className="kpi-sub">{ms.dist_route_km} km to sail path</div>
                </div>
                <div className="vital-cell">
                  <div className="k">Near Hotel</div>
                  <div className="v">{g.within_15km_hotel} / {g.within_30km_hotel}</div>
                  <div className="kpi-sub">&lt;15km / &lt;30km quakes</div>
                </div>
              </div>
            );
          })()}

          <div className="scroll-list">
            {quakeList.map((q) => {
              const cls = q.mag >= 4.0 ? 'mag-high' : q.mag >= 3.0 ? 'mag-med' : 'mag-low';
              const fresh = now.getTime() - (q.time_ms || 0) < 15 * 60 * 1000;
              return (
                <div
                  className={`quake-row${selectedQuakeId === q.id ? ' selected' : ''}${fresh ? ' fresh' : ''}`}
                  key={q.id}
                  onClick={() => focusQuake(q)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      focusQuake(q);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <div className={`mag-badge ${cls}`}>M{q.mag.toFixed(1)}</div>
                  <div>
                    <div className="quake-place">
                      {q.place}
                      {q.felt ? <span className="ext-pill" style={{ marginLeft: 8 }}>{q.felt} felt (DYFI)</span> : null}
                      {q.mmi ? <span className="ext-pill" style={{ marginLeft: 6 }}>MMI {Number(q.mmi).toFixed(1)}</span> : null}
                      {q.shakealert ? <span className="alert-pill" style={{ marginLeft: 6 }}>SHAKEALERT</span> : null}
                    </div>
                    <div className="quake-meta">
                      {ageLabel(q.time_ms, now.getTime())}
                      {' · '}
                      Hotel: {q.dist_hotel_mi != null ? `${q.dist_hotel_mi} mi (${q.bearing_from_hotel})` : `${q.dist_family_km} km`}
                      {q.dist_port_mi != null ? ` · Port: ${q.dist_port_mi} mi` : ''}
                      {q.dist_route_mi != null ? ` · Route: ${q.dist_route_mi} mi` : ''}
                      {` · Depth ${q.depth_km} km`}
                    </div>
                  </div>
                  {q.url && (
                    <a
                      className="ext-pill"
                      href={q.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      USGS ↗
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>

      </section>

        <TelemetryCharts data={data} part="quakes" />
      </section>

      <PicLightbox
        pics={tripPics.pics}
        activePicId={tripPics.activePicId}
        itinerary={data.trip.itinerary}
        onClose={tripPics.closePic}
        onStep={tripPics.stepPic}
        onRemove={tripPics.removePic}
        onFocusMap={focusPic}
      />

      <footer className="footer-note">
        DLX Studios (Dunker + Lux) · Target Host: <strong>cruise.dlxstudios.ai</strong> · Last Collector Run:{' '}
        {data.generated_at} · {liveNote}
      </footer>
    </div>
  );
}
