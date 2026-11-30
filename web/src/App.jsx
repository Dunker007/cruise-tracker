import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  Anchor,
  Camera,
  Compass,
  ExternalLink,
  Layers,
  MapPin,
  MoreHorizontal,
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
import HeaderClocks from './components/HeaderClocks.jsx';
import { DayPics, PicLightbox, useTripPics } from './components/TripPics.jsx';
import {
  embarkState,
  hourLine,
  itineraryClock,
  portIdForDay,
  resolveActiveDay,
  sailAwayWindow,
  wallParts,
  youAreHereState,
} from './hourBand.js';
import { applyUsgsFeatures, swarmPulse, ageLabel, quakeZone, USGS_CORRIDOR_URL, USGS_LOCAL_URL } from './quake.js';

const GH_DATA_BASE = 'https://dunker007.github.io/cruise-tracker';
const GH_RAW_BASE = 'https://raw.githubusercontent.com/Dunker007/cruise-tracker/main/docs';

function isLocalDevHost() {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h === '127.0.0.1' || h === 'localhost';
}

function liveMediaUrl(relPath) {
  const clean = String(relPath || '').replace(/^\.?\//, '');
  return isLocalDevHost() ? `./${clean}` : `${GH_DATA_BASE}/${clean}`;
}

function fallbackRawMedia(e) {
  const cur = e.currentTarget?.src || '';
  if (cur.startsWith(GH_DATA_BASE)) {
    e.currentTarget.src = cur.replace(GH_DATA_BASE, GH_RAW_BASE);
  }
}

const WMO_MAP = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  80: 'Rain showers',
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

// Keep these cuts in step with the stage media queries in styles.css.
// Fold8 cover is ~10:16, open landscape ~4:3, open portrait ~3:4.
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
  main: '4:3',
  read: '3:4',
  cover: '10:16',
};

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [wxTarget, setWxTarget] = useState('family'); // 'family' | 'ship'
  const [quakeSort, setQuakeSort] = useState('latest');
  const [selectedQuakeId, setSelectedQuakeId] = useState(null);
  const [layers, setLayers] = useState({
    route: true,
    quakes: true,
    buoys: false,
    swell: false,
    radar: true,
    nautical: true,
    pics: true,
  });
  const [basemap, setBasemap] = useState('street');
  const [focusTarget, setFocusTarget] = useState(null);
  const [followShip, setFollowShip] = useState(false);
  const [activeCamId, setActiveCamId] = useState('port-la-main');
  const [heroCamPinned, setHeroCamPinned] = useState('encore-bow'); // 'encore-bow' | camId | null (auto rotate)
  const [rotIdx, setRotIdx] = useState(0);
  const [selectedPortId, setSelectedPortId] = useState('la');
  const [tlPlaying, setTlPlaying] = useState(false);
  const [tlScrubIndex, setTlScrubIndex] = useState(null);
  const [liveNote, setLiveNote] = useState('Collector snapshot loaded');
  const [liveSyncedAt, setLiveSyncedAt] = useState(0);
  const [stage, setStage] = useState(() => (typeof window !== 'undefined' ? readStage() : ''));
  const [viewMode, setViewMode] = useState('full'); // 'auto' | 'glance' | 'full'
  const [hold, setHold] = useState(() => {
    try {
      return sessionStorage.getItem('dlx-hold') || 'landscape';
    } catch {
      return 'landscape';
    }
  });
  const [fullScreen, setFullScreen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) : false
  );
  const tripPics = useTripPics();
  const dataRef = useRef(null);
  dataRef.current = data;

  // Minute-level clock for story copy & alert expirations (HeaderClocks handles 1s ticking locally).
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return undefined;
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const lists = Object.values(STAGE_QUERY).map((query) => window.matchMedia(query));
    const apply = () => setStage(readStage());
    apply();
    lists.forEach((list) => list.addEventListener('change', apply));
    return () => lists.forEach((list) => list.removeEventListener('change', apply));
  }, []);

  const isGlanceStage = stage === 'hdtv' || stage === 'main';
  const isGlance = viewMode === 'auto' ? isGlanceStage : viewMode === 'glance';

  useEffect(() => {
    const fold = stage === 'main' || stage === 'read' || stage === 'cover';
    if (fold && !isGlance) document.documentElement.dataset.hold = hold;
    else delete document.documentElement.dataset.hold;
  }, [hold, stage, isGlance]);

  useEffect(() => {
    const sync = () => setFullScreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  // Close open <details class="pop-menu"> or map-legend-pop on Escape or outside click.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('details.pop-menu[open], details.map-legend-pop[open]').forEach((el) => {
          el.removeAttribute('open');
        });
      }
    };
    const onPointer = (e) => {
      document.querySelectorAll('details.pop-menu[open], details.map-legend-pop[open]').forEach((el) => {
        if (!el.contains(e.target)) el.removeAttribute('open');
      });
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  async function toggleFullScreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* browser refused fullscreen */
    }
  }

  async function chooseHold(next) {
    setHold(next);
    if (next === 'portrait' && stage === 'main') {
      setViewMode('full');
    }
    try {
      sessionStorage.setItem('dlx-hold', next);
    } catch {
      /* private mode */
    }
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    } catch {
      /* optional */
    }
    try {
      await screen.orientation?.lock(next);
    } catch {
      /* desktop display */
    }
  }

  const [tlScope, setTlScope] = useState('cruise'); // 'cruise' | 'inbound'
  const initTlRef = useRef(false);
  const inboundAtTailRef = useRef(true);
  const tlFrames =
    (tlScope === 'inbound' ? data?.ship?.cam_timelapse_inbound : data?.ship?.cam_timelapse) || [];
  const cruiseTlLen = data?.ship?.cam_timelapse?.length || 0;
  const inboundTlLen = data?.ship?.cam_timelapse_inbound?.length || 0;

  useEffect(() => {
    if (!data || initTlRef.current) return;
    initTlRef.current = true;
    if (cruiseTlLen === 0 && inboundTlLen > 1) {
      setTlScope('inbound');
      setTlScrubIndex(inboundTlLen - 1);
      inboundAtTailRef.current = true;
    }
  }, [data, cruiseTlLen, inboundTlLen]);

  useEffect(() => {
    if (tlScope === 'inbound' && !tlPlaying && inboundAtTailRef.current) {
      if (cruiseTlLen > 0) {
        setTlScope('cruise');
        setTlScrubIndex(null);
      } else if (inboundTlLen > 1) {
        setTlScrubIndex(inboundTlLen - 1);
      }
    }
  }, [cruiseTlLen, inboundTlLen, tlScope, tlPlaying]);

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
      const ts = Date.now();
      const urls = isLocalDevHost()
        ? [`./data/voyage-data.json?t=${ts}`]
        : [
            `${GH_DATA_BASE}/data/voyage-data.json?t=${ts}`,
            `${GH_RAW_BASE}/data/voyage-data.json?t=${ts}`,
            `./data/voyage-data.json?t=${ts}`,
          ];
      let json = null;
      let lastErr = null;
      for (const u of urls) {
        try {
          const res = await fetch(u);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          json = await res.json();
          if (json?.generated_at) break;
        } catch (e) {
          lastErr = e;
        }
      }
      if (!json) throw lastErr || new Error('Snapshot unavailable');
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
    const BURST_START_MS = Date.UTC(2026, 10, 29, 22, 55, 0); // 2:55 PM PST Nov 29
    const BURST_END_MS = Date.UTC(2026, 10, 30, 1, 40, 0); // 5:40 PM PST Nov 29
    let lastCheck = Date.now();
    loadSnapshot();
    const tick = () => {
      if (document.hidden) return;
      const nowMs = Date.now();
      const inBurst = nowMs >= BURST_START_MS && nowMs <= BURST_END_MS;
      if (inBurst || nowMs - lastCheck >= 5 * 60 * 1000) {
        lastCheck = nowMs;
        loadSnapshot({ onlyIfNewer: true });
      }
    };
    const id = setInterval(tick, 60 * 1000);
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
        if (!stop) setLiveNote('USGS sync delayed — latest snapshot still on screen');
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

  const resolvedActive = data ? resolveActiveDay(data.trip, now) : null;
  const resolvedDateKey = resolvedActive?.date || null;
  const lastActiveDateRef = useRef(null);
  useEffect(() => {
    if (!data || !resolvedDateKey || lastActiveDateRef.current === resolvedDateKey) return;
    lastActiveDateRef.current = resolvedDateKey;
    const initHere = youAreHereState(data, new Date());
    setSelectedPortId(initHere.defaultPortId);
    if ((data.cameras || []).some((c) => c.id === initHere.defaultCamId)) {
      setActiveCamId(initHere.defaultCamId);
    }
    if ((resolvedActive?.day ?? 3) < 3) {
      setLayers((l) => ({ ...l, quakes: true }));
    }
    if (initHere.initialFocus) {
      setFocusTarget({ ...initHere.initialFocus, t: Date.now() });
    }
  }, [data, resolvedDateKey, resolvedActive?.day]);

  const sailAway = data
    ? sailAwayWindow({ active: resolvedActive, ais: data.ship?.ais, now, days: data.trip?.itinerary })
    : { active: false, stage: 'idle', preferredCamId: 'encore-bow', rotationIds: ['encore-bow'] };

  // Gentle 45-second camera rotation in Glance mode (pauses if reduced motion, pinned cam, timelapse active, or Sail-Away lock).
  useEffect(() => {
    if (
      !isGlance ||
      heroCamPinned != null ||
      sailAway.active ||
      sailAway.rotationIds.length <= 1 ||
      tlPlaying ||
      tlScrubIndex != null ||
      reducedMotion
    ) {
      return undefined;
    }
    const id = setInterval(() => {
      setRotIdx((i) => (i + 1) % sailAway.rotationIds.length);
    }, 45000);
    return () => clearInterval(id);
  }, [isGlance, heroCamPinned, sailAway.active, sailAway.rotationIds.length, tlPlaying, tlScrubIndex, reducedMotion]);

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

  const activeDay = resolvedActive || resolveActiveDay(data.trip, now);
  const ais = data.ship.ais || {};
  const here = youAreHereState(data, now);
  const wxObj = wxTarget === 'family' ? data.family_conditions?.weather : data.ship?.weather;
  const marObj = wxTarget === 'family' ? data.family_conditions?.marine : data.ship?.marine;
  const glanceWx =
    here.target === 'ship' && data.ship?.weather?.temperature_2m != null
      ? data.ship.weather
      : data.family_conditions?.weather || data.ship?.weather;
  const glanceMar =
    here.target === 'ship' && data.ship?.marine?.wave_height != null
      ? data.ship.marine
      : data.family_conditions?.marine || data.ship?.marine;
  const pulse = swarmPulse(data.earthquakes?.all || [], now.getTime());
  const shipClock = itineraryClock(data.trip.itinerary, activeDay);
  const wallNow = wallParts(now, shipClock.tz);
  const ebNow = embarkState(ais, wallNow.minutes);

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
  // Keep main-screen hazards focused on today & tomorrow; Hermosa quakes (zero tsunami threat) move into For the curious from Day 3 on.
  const elevatedConcerns = (data.concerns || []).filter((item) => {
    if (expiredEvents.has(item.title)) return false;
    if (item.level !== 'HIGH' && item.level !== 'ELEVATED') return false;
    if (activeDay.day >= 3) {
      if (
        (item.category === 'OFFSHORE QUAKES' || item.category === 'SEISMIC SWARM') &&
        /zero tsunami/i.test(item.detail || '')
      ) {
        return false;
      }
      if (item.category === 'PREDICTIVE SEA STATE') {
        const nearDay = new RegExp(`\\bDay\\s*(${activeDay.day}|${activeDay.day + 1})\\b`, 'i');
        if (!nearDay.test(`${item.title} ${item.detail}`)) return false;
      }
    }
    return true;
  });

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

  const camsById = Object.fromEntries((data.cameras || []).map((c) => [c.id, c]));
  const heroRotationIds = sailAway.rotationIds.filter((id) => id === 'encore-bow' || camsById[id]);
  const secondaryCamId = heroRotationIds.find((id) => id !== 'encore-bow') || null;
  const secondaryCam = secondaryCamId ? camsById[secondaryCamId] : null;

  const heroCamId = (() => {
    if (tlPlaying || tlScrubIndex != null) return 'encore-bow';
    if (heroCamPinned && (heroCamPinned === 'encore-bow' || camsById[heroCamPinned])) {
      return heroCamPinned;
    }
    if (sailAway.active && (sailAway.preferredCamId === 'encore-bow' || camsById[sailAway.preferredCamId])) {
      return sailAway.preferredCamId;
    }
    if (isGlance && heroRotationIds.length > 1 && !reducedMotion) {
      return heroRotationIds[rotIdx % heroRotationIds.length];
    }
    return 'encore-bow';
  })();

  const keepSecondaryMounted =
    Boolean(secondaryCam) &&
    (heroCamId === secondaryCam.id || (isGlance && heroCamPinned == null && heroRotationIds.length > 1 && !reducedMotion));

  function engageFollowShip() {
    setFollowShip(true);
    if (activeDay.phase === 'embarkation' && !ebNow.departed) {
      setFocusTarget({ type: 'embark', t: Date.now() });
    } else if (ais.lat != null && ais.lon != null) {
      setFocusTarget({ type: 'ship', t: Date.now() });
    } else {
      setFocusTarget({ type: 'family', t: Date.now() });
    }
  }

  function showBubble(day) {
    if (!day) return;
    setFollowShip(false);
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
    setFollowShip(false);
    setSelectedQuakeId(q.id);
    setLayers((l) => ({ ...l, quakes: true }));
    setFocusTarget({ type: 'quake', id: q.id, lat: q.lat, lon: q.lon, t: Date.now() });
    document.querySelector('.hero-grid')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  }

  function focusPic(pic) {
    if (!pic || !Number.isFinite(pic.lat) || !Number.isFinite(pic.lon)) return;
    setFollowShip(false);
    setLayers((l) => ({ ...l, pics: true }));
    setFocusTarget({ type: 'pic', id: pic.id, lat: pic.lat, lon: pic.lon, t: Date.now() });
    document.querySelector('.hero-grid')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  }

  const hasUrgentStatus = liveAlerts.length > 0 || elevatedConcerns.length > 0;

  return (
    <div className={`app-shell${isGlance ? ' is-glance' : ' is-full'}${sailAway.active ? ' is-sail-away' : ''}`}>
      {/* Active Weather / Marine Alerts */}
      {liveAlerts.length > 0 && (
        <div className="alert-banner" role="alert">
          <span className="alert-pill">
            <AlertTriangle size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            Weather alert
          </span>
          {liveAlerts.map((al, i) => (
            <span key={al.id || i}>
              <strong>{al.event}:</strong> {al.headline}
            </span>
          ))}
        </div>
      )}

      {/* Header */}
      <header className="cmd-header">
        <div className="brand-block">
          <div className="brand-kicker">
            CRUISE.DLXSTUDIOS.AI
            {STAGE_LABEL[stage] ? <span className="stage-tag">{STAGE_LABEL[stage]}</span> : null}
          </div>
          <h1>
            <span className={`status-dot${hasUrgentStatus ? ' alert' : ''}`} />
            Heather &amp; Dan
          </h1>
          <p className="brand-line">
            H&amp;D&apos;s live and projected stats, for the port stop and the day they choose.
          </p>
          {!isGlance && (
            <div className="brand-sub">
              <strong>Now:</strong> {activeDay.location}
              <span className="loc-est">
                {here.target === 'ship'
                  ? 'Aboard Norwegian Encore · live AIS (Automatic Identification System) ship radio position'
                  : 'Location estimated from the shared itinerary · Ship tracked via AIS (Automatic Identification System)'}
              </span>
            </div>
          )}
        </div>

        <HeaderClocks
          generatedAt={data.generated_at}
          liveSyncedAt={liveSyncedAt}
          shipClock={shipClock}
          activeDayNum={activeDay.day}
          totalDays={data.trip.total_days}
        />

        {!isGlance && band ? <p className="hour-band">{band}</p> : null}

        <div className="header-actions">
          <div className="view-switch" role="group" aria-label="Screen layout">
            <button
              type="button"
              className={`btn view-btn${isGlance ? ' active' : ''}`}
              aria-pressed={isGlance}
              onClick={() => setViewMode('glance')}
              title="One-screen TV and desk view with no scrolling"
            >
              Glance
            </button>
            <button
              type="button"
              className={`btn view-btn${!isGlance ? ' active' : ''}`}
              aria-pressed={!isGlance}
              onClick={() => setViewMode('full')}
              title="Full scrollable voyage page with ports, cameras, and details"
            >
              Full page
            </button>
          </div>

          <button
            type="button"
            className="btn"
            onClick={() => refreshLiveFeeds({ auto: false })}
            disabled={refreshing}
            title="Pull the latest ship position and weather straight into this browser"
          >
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'Syncing…' : 'Live sync'}
          </button>

          <button
            type="button"
            className="btn"
            onClick={tripPics.openPicker}
            title="Add photos from this device (kept private in this browser)"
          >
            <Camera size={14} /> Trip pics{tripPics.pics.length > 0 ? ` (${tripPics.pics.length})` : ''}
          </button>

          <details className="pop-menu header-more">
            <summary className="btn icon-btn" aria-label="Display and print options" title="Display & print options">
              <MoreHorizontal size={16} />
            </summary>
            <div className="pop-panel right">
              <button
                type="button"
                className="pop-item"
                onClick={(e) => {
                  e.currentTarget.closest('details')?.removeAttribute('open');
                  toggleFullScreen();
                }}
              >
                {fullScreen ? 'Exit full screen' : 'Full screen'}
              </button>
              <button
                type="button"
                className={`pop-item${foldHold && hold === 'landscape' ? ' on' : ''}`}
                onClick={(e) => {
                  e.currentTarget.closest('details')?.removeAttribute('open');
                  chooseHold('landscape');
                }}
              >
                Landscape hold
              </button>
              <button
                type="button"
                className={`pop-item${foldHold && hold === 'portrait' ? ' on' : ''}`}
                onClick={(e) => {
                  e.currentTarget.closest('details')?.removeAttribute('open');
                  chooseHold('portrait');
                }}
              >
                Portrait hold (Fold)
              </button>
              <button
                type="button"
                className="pop-item"
                onClick={(e) => {
                  e.currentTarget.closest('details')?.removeAttribute('open');
                  window.print();
                }}
              >
                Print trip highlights
              </button>
            </div>
          </details>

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

      {/* Glance 3-Second Story & Weather Ribbon */}
      {isGlance && (
        <section className="glance-ribbon" aria-label="Right now summary">
          <div className="glance-story">
            <div className="glance-eyebrow">
              {sailAway.active ? (
                <span className="sail-tag">● Sail-away watch</span>
              ) : (
                <span className="now-tag">Now</span>
              )}
              <strong>{activeDay.location}</strong>
              <span className="glance-where">
                · {here.target === 'ship'
                  ? 'Aboard Norwegian Encore · live AIS (Automatic Identification System)'
                  : `${here.shipSubline} · AIS (Automatic Identification System)`}
              </span>
            </div>
            <p className="glance-headline">{band}</p>
          </div>

          <div className="glance-metrics" aria-label="Current weather and sea conditions">
            <div className="glance-stat">
              <span className="g-lbl">Air</span>
              <span className="g-val">
                {glanceWx?.temperature_2m != null ? `${Math.round(glanceWx.temperature_2m)}°F` : '—'}
              </span>
              <span className="g-sub">
                {WMO_MAP[glanceWx?.weather_code] || 'Coastal'}
                {glanceWx?.apparent_temperature != null ? ` · feels ${Math.round(glanceWx.apparent_temperature)}°` : ''}
              </span>
            </div>

            <div className="glance-stat">
              <span className="g-lbl">Wind</span>
              <span className="g-val">
                {glanceWx?.wind_speed_10m != null ? `${Math.round(glanceWx.wind_speed_10m)} mph` : '—'}
              </span>
              <span className="g-sub">
                From {degToCompass(glanceWx?.wind_direction_10m)}
                {glanceWx?.wind_gusts_10m != null ? ` · gusts ${Math.round(glanceWx.wind_gusts_10m)}` : ''}
              </span>
            </div>

            <div className="glance-stat">
              <span className="g-lbl">{Number(ais.sog) >= 1 ? 'Ship & sea' : 'Sea & water'}</span>
              <span className="g-val">
                {Number(ais.sog) >= 1
                  ? `${Number(ais.sog).toFixed(1)} kn`
                  : glanceMar?.wave_height != null
                    ? `${glanceMar.wave_height.toFixed(1)} ft`
                    : '—'}
              </span>
              <span className="g-sub">
                {Number(ais.sog) >= 1 && glanceMar?.wave_height != null ? `Waves ${glanceMar.wave_height.toFixed(1)} ft · ` : ''}
                Water {glanceMar?.sea_surface_temp_f != null ? `${Math.round(glanceMar.sea_surface_temp_f)}°F` : '—'}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Hero Grid: Map + Live Camera Stage */}
      <section className="hero-grid">
        <div className="card map-card">
          <div className="card-head">
            <div className="card-title">
              <Compass size={15} /> Around Heather &amp; Dan
            </div>
            <div className="map-controls">
              <button
                type="button"
                className={`mini-btn ${followShip ? 'on' : ''}`}
                aria-pressed={followShip}
                onClick={engageFollowShip}
                title="Center on Norwegian Encore and keep following as she moves"
              >
                Follow ship
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={() => {
                  setFollowShip(false);
                  setFocusTarget({ type: 'route', t: Date.now() });
                }}
                title="Zoom out to the full 10-day Mexican Riviera route"
              >
                Route
              </button>
              <button
                type="button"
                className={`mini-btn ${layers.radar ? 'on' : ''}`}
                aria-pressed={layers.radar}
                onClick={() => setLayers((l) => ({ ...l, radar: !l.radar }))}
              >
                Radar
              </button>
              <select
                className="mini-select"
                aria-label="Map style"
                value={basemap}
                onChange={(e) => setBasemap(e.target.value)}
              >
                <option value="street">Street</option>
                <option value="hybrid">Satellite</option>
                <option value="ocean">Ocean</option>
                <option value="dark">Dark</option>
              </select>

              <details className="pop-menu">
                <summary className="mini-btn">
                  <Layers size={12} /> Layers ▾
                </summary>
                <div className="pop-panel right">
                  <button
                    type="button"
                    className={`pop-item${layers.route ? ' on' : ''}`}
                    aria-pressed={layers.route}
                    onClick={() => setLayers((l) => ({ ...l, route: !l.route }))}
                  >
                    Cruise route &amp; ship track
                  </button>
                  <button
                    type="button"
                    className={`pop-item${layers.nautical ? ' on' : ''}`}
                    aria-pressed={layers.nautical}
                    onClick={() => setLayers((l) => ({ ...l, nautical: !l.nautical }))}
                  >
                    Nautical channels &amp; buoys
                  </button>
                  <button
                    type="button"
                    className={`pop-item${layers.swell ? ' on' : ''}`}
                    aria-pressed={layers.swell}
                    onClick={() => setLayers((l) => ({ ...l, swell: !l.swell }))}
                  >
                    Daily sea-state forecast
                  </button>
                  <button
                    type="button"
                    className={`pop-item${layers.buoys ? ' on' : ''}`}
                    aria-pressed={layers.buoys}
                    onClick={() => setLayers((l) => ({ ...l, buoys: !l.buoys }))}
                  >
                    NOAA buoys &amp; DART sensors
                  </button>
                  <button
                    type="button"
                    className={`pop-item${layers.quakes ? ' on' : ''}`}
                    aria-pressed={layers.quakes}
                    onClick={() => setLayers((l) => ({ ...l, quakes: !l.quakes }))}
                  >
                    Offshore quakes ({data.earthquakes.total_corridor})
                  </button>
                  {tripPics.gpsPics.length > 0 && (
                    <button
                      type="button"
                      className={`pop-item${layers.pics ? ' on' : ''}`}
                      aria-pressed={layers.pics}
                      onClick={() => setLayers((l) => ({ ...l, pics: !l.pics }))}
                    >
                      Trip photo pins ({tripPics.gpsPics.length})
                    </button>
                  )}
                </div>
              </details>
            </div>
          </div>

          <div className="map-stage">
            <TacticalMap
              data={data}
              layers={layers}
              focusTarget={focusTarget}
              basemap={basemap}
              here={here}
              gpsPics={tripPics.gpsPics}
              onOpenPic={tripPics.openPic}
              followShip={followShip}
              onUserPan={() => setFollowShip(false)}
            />

            <details className="map-legend-pop">
              <summary className="legend-toggle">
                <MapPin size={12} /> Map key ▾
              </summary>
              <div className="legend-popover" aria-label="Map key">
                <div className="legend-list">
                  <div className="legend-item">
                    <span className="leg-swatch">
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="#10b981" stroke="#042f2e" strokeWidth="1.5">
                        <path d="M12 2L19 20L12 16L5 20L12 2Z" />
                      </svg>
                    </span>
                    <div>Norwegian Encore<small>Live ship position</small></div>
                  </div>
                  <div className="legend-item">
                    <span className="leg-swatch">
                      <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#f59e0b', border: '2px solid #fde68a' }} />
                    </span>
                    <div>Heather &amp; Dan<small>{here.sub}</small></div>
                  </div>
                  <div className="legend-item">
                    <span className="leg-swatch">
                      <span style={{ width: 16, height: 3, background: '#10b981', borderRadius: 2 }} />
                    </span>
                    <div>Her cruise so far<small>Since 3:00 PM Sun boarding</small></div>
                  </div>
                  {(data.history?.inbound?.ais_track?.length || 0) > 1 ? (
                    <div className="legend-item">
                      <span className="leg-swatch">
                        <span style={{ width: 16, borderTop: '2px dotted #94a3b8' }} />
                      </span>
                      <div>Encore&apos;s arrival<small>Days 1–3, before boarding</small></div>
                    </div>
                  ) : null}
                  <div className="legend-item">
                    <span className="leg-swatch">
                      <span style={{ width: 16, borderTop: '2px dashed #38bdf8' }} />
                    </span>
                    <div>Planned route<small>10-day Mexican Riviera loop</small></div>
                  </div>
                  <div className="legend-item">
                    <span className="leg-swatch">
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0ea5e9', border: '2px solid #38bdf8' }} />
                    </span>
                    <div>Port stop<small>San Pedro · Cabo · Mazatlán · PV</small></div>
                  </div>
                  {layers.quakes && (
                    <div className="legend-item">
                      <span className="leg-swatch">
                        <span style={{ width: 12, height: 12, borderRadius: '50%', background: 'rgba(239,68,68,0.35)', border: '2px solid #ef4444' }} />
                      </span>
                      <div>Offshore quakes<small>USGS since Nov 27</small></div>
                    </div>
                  )}
                </div>
              </div>
            </details>
          </div>
        </div>

        {/* Live Camera & Ship Card */}
        <div className="card cam-card">
          <div className="card-head">
            <div className="card-title">
              <Camera size={15} />{' '}
              {heroCamId === 'encore-bow'
                ? 'Encore bow cam'
                : secondaryCam?.short || secondaryCam?.name || 'Live camera'}
            </div>
            <div className="map-controls">
              <button
                type="button"
                className={`mini-btn ${heroCamId === 'encore-bow' && heroCamPinned === 'encore-bow' ? 'on' : heroCamId === 'encore-bow' && !secondaryCam ? 'on' : ''}`}
                aria-pressed={heroCamId === 'encore-bow'}
                onClick={() => {
                  setHeroCamPinned('encore-bow');
                }}
              >
                Encore bow
              </button>
              {secondaryCam && (
                <button
                  type="button"
                  className={`mini-btn ${heroCamId === secondaryCam.id && heroCamPinned === secondaryCam.id ? 'on' : ''}`}
                  aria-pressed={heroCamId === secondaryCam.id}
                  onClick={() => {
                    setTlPlaying(false);
                    setTlScrubIndex(null);
                    setHeroCamPinned(secondaryCam.id);
                  }}
                >
                  {secondaryCam.short || 'Harbor live'}
                </button>
              )}
              {secondaryCam && isGlance && !reducedMotion && (
                <button
                  type="button"
                  className={`mini-btn ${heroCamPinned == null ? 'on' : ''}`}
                  aria-pressed={heroCamPinned == null}
                  onClick={() => {
                    setTlPlaying(false);
                    setTlScrubIndex(null);
                    setHeroCamPinned(null);
                  }}
                  title={
                    sailAway.active
                      ? 'Automatically tracks the sail-away camera'
                      : 'Gently alternates between the bow cam and harbor camera every 45 seconds'
                  }
                >
                  {sailAway.active ? '● Sail-away auto' : 'Auto 45s'}
                </button>
              )}
              {!isGlance && (
                <span className="card-meta">IMO {data.ship.imo}</span>
              )}
            </div>
          </div>

          <div className="cam-frame hero-bow-cam hero-cam-stage">
            {/* Pane 1: Encore Bridge Bow Cam */}
            <div className={`cam-pane${heroCamId === 'encore-bow' ? ' is-shown' : ' is-hidden'}`}>
              {(() => {
                const frames = tlFrames;
                const isLiveCam = tlScope === 'cruise' && !tlPlaying && tlScrubIndex == null;
                const safeIdx =
                  tlScrubIndex == null
                    ? Math.max(0, frames.length - 1)
                    : Math.min(tlScrubIndex, Math.max(0, frames.length - 1));
                const activeFrame = !isLiveCam && frames.length > 0 ? frames[safeIdx] : null;
                const scopeLabel = tlScope === 'inbound' ? "Encore's arrival" : 'Timelapse';
                return (
                  <>
                    <img
                      src={
                        activeFrame
                          ? liveMediaUrl(activeFrame.file)
                          : liveMediaUrl(`cam/latest.jpg?t=${encodeURIComponent(data.generated_at)}`)
                      }
                      onError={fallbackRawMedia}
                      alt="View from Norwegian Encore's bridge, looking forward over the bow"
                      decoding="async"
                    />
                    <div className="cam-overlay">
                      <span className={`live-tag${isLiveCam ? '' : ' archive'}`}>
                        <Radio size={12} />{' '}
                        {isLiveCam
                          ? '● Live bow cam'
                          : tlPlaying
                            ? scopeLabel
                            : tlScope === 'inbound'
                              ? "Encore's arrival"
                              : 'Saved frame'}
                      </span>
                      <span>
                        {activeFrame
                          ? `${fmtFrameStamp(activeFrame.label, shipClock.tz, shipClock.tag)} · ${safeIdx + 1}/${frames.length}`
                          : `${fmtFrameStamp(
                              data.ship.bridge_cam?.captured_at
                                ? `${data.ship.bridge_cam.captured_at.slice(0, 4)}-${data.ship.bridge_cam.captured_at.slice(4, 6)}-${data.ship.bridge_cam.captured_at.slice(6, 8)}T${data.ship.bridge_cam.captured_at.slice(9, 11)}:${data.ship.bridge_cam.captured_at.slice(11, 13)}:00Z`
                                : data.generated_at,
                              shipClock.tz,
                              shipClock.tag
                            )}`}
                      </span>
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Pane 2: Keep secondary live stream warm during rotation / sail-away */}
            {keepSecondaryMounted && secondaryCam && (
              <div className={`cam-pane${heroCamId === secondaryCam.id ? ' is-shown' : ' is-hidden'}`}>
                {secondaryCam.type === 'iframe' && (
                  <iframe
                    src={secondaryCam.src}
                    title={secondaryCam.name}
                    style={{ width: '100%', height: '100%', border: 0 }}
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                )}
                {secondaryCam.type === 'youtube' && (
                  <iframe
                    src={`https://www.youtube.com/embed/${secondaryCam.youtube_id}?autoplay=0&mute=1&rel=0`}
                    title={secondaryCam.name}
                    style={{ width: '100%', height: '100%', border: 0 }}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                )}
              </div>
            )}
          </div>

          {/* Timelapse Scrubber (when viewing Encore bow cam) or Channel Note (when viewing harbor stream) */}
          {heroCamId === 'encore-bow' ? (
            (() => {
              const cruiseFrames = data.ship.cam_timelapse || [];
              const inboundFrames = data.ship.cam_timelapse_inbound || [];
              if (cruiseFrames.length <= 1 && inboundFrames.length <= 1) return null;
              const frames = tlFrames;
              const isLiveCam = tlScope === 'cruise' && !tlPlaying && tlScrubIndex == null;
              const canPlay = frames.length > 1;
              const sliderVal =
                tlScrubIndex == null ? Math.max(0, frames.length - 1) : Math.min(tlScrubIndex, frames.length - 1);
              const chooseScope = (scope) => {
                setHeroCamPinned('encore-bow');
                setTlPlaying(false);
                setTlScope(scope);
                inboundAtTailRef.current = false;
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
                      setHeroCamPinned('encore-bow');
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
                  {canPlay && (
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => {
                        setHeroCamPinned('encore-bow');
                        if (tlPlaying) setTlPlaying(false);
                        else {
                          inboundAtTailRef.current = false;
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
                        setHeroCamPinned('encore-bow');
                        setTlPlaying(false);
                        inboundAtTailRef.current = tlScope === 'inbound' && idx >= frames.length - 1;
                        setTlScrubIndex(tlScope === 'cruise' && idx >= frames.length - 1 ? null : idx);
                      }}
                    />
                  )}
                </div>
              );
            })()
          ) : (
            <div className="cam-caption-bar">
              <span>{secondaryCam?.name} · {secondaryCam?.notes || secondaryCam?.location}</span>
              <div className="cam-caption-links">
                {secondaryCam?.page_url && (
                  <a className="text-link" href={secondaryCam.page_url} target="_blank" rel="noreferrer">
                    Port page ↗
                  </a>
                )}
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setHeroCamPinned('encore-bow')}
                >
                  Bow cam →
                </button>
              </div>
            </div>
          )}

          <div className="vitals-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="vital-cell">
              <div className="k">Where she is</div>
              <div className="v">
                {ebNow.alongside && activeDay.phase === 'embarkation'
                  ? 'San Pedro · Berth 91–93'
                  : ais.lat != null
                    ? `${ais.lat.toFixed(2)}°N, ${Math.abs(ais.lon).toFixed(2)}°W`
                    : '—'}
              </div>
              <div className="kpi-sub">
                {Number(ais.sog) >= 0.5
                  ? `${ais.sog} kn · heading ${degToCompass(ais.heading ?? ais.cog)}`
                  : 'Alongside · moored in port'}
              </div>
            </div>
            <div className="vital-cell">
              <div className="k">Next up</div>
              <div className="v">
                {activeDay.phase === 'embarkation' && !ebNow.departed
                  ? wallNow.minutes < 15 * 60
                    ? 'All aboard 3:00 PM PST'
                    : 'Sails 4:00 PM PST'
                  : `${ais.destination || 'Cabo San Lucas'}`}
              </div>
              <div className="kpi-sub">{here.shipSubline}</div>
            </div>
          </div>

          {!isGlance && (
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
          )}
        </div>
      </section>

      {/* Scrollable Explore / Read Sections (hidden in Glance mode, always included for Print) */}
      <div className="below-fold">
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
            Trip pics stay on this device. The camera timestamp places each photo on its voyage day.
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

        {/* Predictive Cruise Path */}
        {data.predictive_path?.length > 0 && (
          <section className="card" style={{ marginBottom: 16 }}>
            <div className="card-head">
              <div className="card-title">
                <Wind size={15} /> Voyage Path · Ship and Weather
              </div>
              <span className="card-meta">
                East Pacific outlook: {data.storms?.nhc_epac?.[0]?.title?.slice(0, 65) || 'Monitoring'}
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
                          document.querySelector('.hero-grid')?.scrollIntoView({
                            behavior: reducedMotion ? 'auto' : 'smooth',
                            block: 'start',
                          });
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
                            {leg.sea_rating === 'ROUGH'
                              ? 'Rough water'
                              : leg.sea_rating === 'MODERATE'
                                ? 'A little motion'
                                : 'Easy water'}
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

        {/* All 5 Key Stops Weather & Sea Strip */}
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
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedPortId(pt.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedPortId(pt.id);
                    }
                  }}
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
                    {pt.name} — 5-Day Port Forecast &amp; Daylight
                  </div>
                  <span className="card-meta">
                    Local time: {fmtClock(now, pt.tz || 'America/Los_Angeles')} · Sunrise {d.sunrise?.[0]?.slice(11)} · Sunset {d.sunset?.[0]?.slice(11)}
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
                type="button"
                className={`mini-btn ${wxTarget === 'family' ? 'on' : ''}`}
                aria-pressed={wxTarget === 'family'}
                onClick={() => setWxTarget('family')}
              >
                <MapPin size={11} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                With them ({activeDay.day <= 2 ? 'Hermosa Beach' : activeDay.day === 3 && !ebNow.departed ? 'San Pedro' : 'Onboard'})
              </button>
              <button
                type="button"
                className={`mini-btn ${wxTarget === 'ship' ? 'on' : ''}`}
                aria-pressed={wxTarget === 'ship'}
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
              <li>Barometer {wxObj?.surface_pressure?.toFixed(0) ?? '—'} mb</li>
              <li>Longer swell {marObj?.swell_wave_height?.toFixed(1) ?? '—'} ft every {marObj?.swell_wave_period?.toFixed(0) ?? '—'} seconds, from {degToCompass(marObj?.wave_direction)}</li>
              <li>Water {marObj?.sea_surface_temp_c ?? '—'}°C</li>
              {wxTarget === 'family' && data.senses?.air ? (
                <li>Air quality {data.senses.air.category} ({data.senses.air.us_aqi}), fine particles {data.senses.air.pm2_5 ?? '—'}</li>
              ) : null}
            </ul>
          </details>
        </section>

        {/* Live Ship & Port Cams Wall (only mounts active iframe when Full view is open) */}
        {!isGlance && data.cameras?.length > 0 && (() => {
          const currentCam = data.cameras.find((c) => c.id === activeCamId) || data.cameras[0];
          const duplicateInHero = keepSecondaryMounted && secondaryCam?.id === currentCam.id && heroCamId === currentCam.id;
          return (
            <section className="card cam-wall-section" style={{ marginBottom: 16 }}>
              <div className="card-head">
                <div className="card-title">
                  <Camera size={15} /> Cameras along the way ({data.cameras.length})
                </div>
                <div className="map-controls">
                  {data.cameras.map((cam) => (
                    <button
                      type="button"
                      key={cam.id}
                      className={`mini-btn ${currentCam.id === cam.id ? 'on' : ''}`}
                      aria-pressed={currentCam.id === cam.id}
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
                      src={liveMediaUrl(`${currentCam.src}?t=${encodeURIComponent(data.generated_at)}`)}
                      onError={fallbackRawMedia}
                      alt={currentCam.name}
                    />
                  )}
                  {currentCam.type === 'live_image' && (
                    <img
                      src={`${currentCam.src}?t=${Math.floor(now.getTime() / 30000)}`}
                      alt={currentCam.name}
                    />
                  )}
                  {currentCam.type === 'youtube' && !duplicateInHero && (
                    <iframe
                      src={`https://www.youtube.com/embed/${currentCam.youtube_id}?autoplay=0&mute=1&rel=0`}
                      title={currentCam.name}
                      style={{ width: '100%', height: '100%', border: 0 }}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  )}
                  {currentCam.type === 'iframe' && !duplicateInHero && (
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
                  {(currentCam.type === 'external' || duplicateInHero) && (
                    <div className="cam-external-card">
                      <Camera size={28} color="#38bdf8" />
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{currentCam.name}</div>
                      <div style={{ fontSize: 12, color: '#8da2bf', maxWidth: 420 }}>
                        {duplicateInHero
                          ? 'Currently playing in the top camera panel above.'
                          : currentCam.notes}
                      </div>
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
                      role="button"
                      tabIndex={0}
                      style={{
                        cursor: 'pointer',
                        borderColor: currentCam.id === cam.id ? '#38bdf8' : undefined,
                        background: currentCam.id === cam.id ? 'rgba(56,189,248,0.12)' : undefined,
                      }}
                      onClick={() => setActiveCamId(cam.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveCamId(cam.id);
                        }
                      }}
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
                          Direct link <ExternalLink size={10} />
                        </a>
                        {cam.alt_url && (
                          <a
                            className="ext-pill"
                            href={cam.alt_url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                          >
                            Backup view <ExternalLink size={10} />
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

        {/* Active Marine / Weather Hazard Strip */}
        {elevatedConcerns.length > 0 ? (
          <section className="card" style={{ marginBottom: 16 }}>
            <div className="card-head">
              <div className="card-title">
                <AlertTriangle size={15} /> Weather and water watch
              </div>
              <span className="card-meta">NWS · NHC · Tsunami Center · Sea State</span>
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
                      {c.level}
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
            <span>No active marine, tropical, or tsunami warnings along today&apos;s route</span>
          </div>
        )}

        {/* For the curious: Buoys, DART, Trip Charts & Hermosa Quakes */}
        {(() => {
          const leadBuoy = (data.buoys || []).find((b) => b.wave_ft != null);
          const darts = data.undersea?.dart_undersea || [];
          const liveDarts = darts.filter((d) => d.status === 'live').length;
          const tsunamiAlert = liveAlerts.some((a) => /tsunami/i.test(`${a.event} ${a.headline}`));
          const totalPos =
            (data.history?.inbound?.ais_track?.length || 0) + (data.history?.ais_track?.length || 0);
          return (
            <details className="card sensor-drawer curious-drawer" style={{ marginBottom: 16 }} open>
              <summary className="sensor-summary">
                <span className="card-title">
                  <Anchor size={15} /> For the curious · Ocean buoys, ship trends &amp; offshore quakes
                </span>
                <span className="sensor-pills">
                  {leadBuoy ? (
                    <span className="ext-pill">
                      Buoy #{leadBuoy.id} · {leadBuoy.wave_ft} ft · {leadBuoy.water_temp_f ?? '—'}°F
                    </span>
                  ) : null}
                  {darts.length > 0 ? (
                    <span className="ext-pill">
                      {liveDarts}/{darts.length} DART · {tsunamiAlert ? 'Tsunami alert' : 'Tsunami clear'}
                    </span>
                  ) : null}
                  <span className="ext-pill">{totalPos} ship readings</span>
                  <span className="ext-pill">{data.earthquakes.total_corridor} USGS quakes</span>
                  <span className="sensor-toggle-hint">Details</span>
                </span>
              </summary>

              <div className="sensor-drawer-body">
                <div style={{ overflowX: 'auto' }}>
                  <div className="kpi-label" style={{ marginBottom: 8 }}>
                    <Anchor size={12} /> NOAA Coastal Buoys
                  </div>
                  <table className="buoy-table">
                    <thead>
                      <tr>
                        <th>Station</th>
                        <th>Location</th>
                        <th>Wave Height</th>
                        <th>Period</th>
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
                        <span className="card-meta">Deep-ocean pressure</span>
                      </div>
                      <div className="scroll-list">
                        {(data.undersea.dart_undersea || []).map((d) => (
                          <div className="news-row" key={d.id}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                              <strong style={{ fontSize: 13 }}>{d.name}</strong>
                              <span className="ext-pill">{d.status}</span>
                            </div>
                            <div className="news-meta">
                              Seafloor depth {d.depth_m} m · {d.water_col_m ? `Water column ${d.water_col_m} m (${d.observed_utc})` : 'NOAA status tracked'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="sensor-subcard">
                      <div className="card-head" style={{ marginBottom: 8 }}>
                        <div className="kpi-label">
                          <Waves size={12} /> NOAA Tide Gauges &amp; Tsunami Bulletins
                        </div>
                        <span className="card-meta">Water level (MLLW) + NTWC</span>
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
                            <strong style={{ fontSize: 12, color: '#38bdf8' }}>NTWC: {ts.title}</strong>
                            <div className="news-meta">{ts.updated}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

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
                  <div className="sensor-subcard">
                    <div className="card-head" style={{ marginBottom: 10 }}>
                      <div className="card-title">
                        <Activity size={15} /> Recent quakes near the Hermosa hotel (Days 1–2)
                      </div>
                      <div className="map-controls">
                        <button
                          type="button"
                          className={`mini-btn ${quakeSort === 'latest' ? 'on' : ''}`}
                          aria-pressed={quakeSort === 'latest'}
                          onClick={() => setQuakeSort('latest')}
                        >
                          Latest ({data.earthquakes.geometry?.within_30km_hotel ?? 0})
                        </button>
                        <button
                          type="button"
                          className={`mini-btn ${quakeSort === 'strongest' ? 'on' : ''}`}
                          aria-pressed={quakeSort === 'strongest'}
                          onClick={() => setQuakeSort('strongest')}
                        >
                          Strongest
                        </button>
                        <button
                          type="button"
                          className={`mini-btn ${quakeSort === 'nearest' ? 'on' : ''}`}
                          aria-pressed={quakeSort === 'nearest'}
                          onClick={() => setQuakeSort('nearest')}
                        >
                          Closest to hotel
                        </button>
                        <button
                          type="button"
                          className={`mini-btn ${quakeSort === 'corridor' ? 'on' : ''}`}
                          aria-pressed={quakeSort === 'corridor'}
                          onClick={() => setQuakeSort('corridor')}
                        >
                          Full corridor
                        </button>
                      </div>
                    </div>

                    <div className="scroll-list" style={{ maxHeight: 300 }}>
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
                                {q.felt ? <span className="ext-pill" style={{ marginLeft: 8 }}>{q.felt} felt</span> : null}
                              </div>
                              <div className="quake-meta">
                                {ageLabel(q.time_ms, now.getTime())}
                                {' · '}
                                Hotel: {q.dist_hotel_mi != null ? `${q.dist_hotel_mi} mi (${q.bearing_from_hotel})` : `${q.dist_family_km} km`}
                                {q.dist_port_mi != null ? ` · Port: ${q.dist_port_mi} mi` : ''}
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

                  <TelemetryCharts data={data} part="quakes" />
                </section>
              </div>
            </details>
          );
        })()}

        <footer className="footer-note">
          DLX Studios (Dunker + Lux) · <strong>cruise.dlxstudios.ai</strong> · Snapshot {data.generated_at} · {liveNote}
        </footer>
      </div>

      <PicLightbox
        pics={tripPics.pics}
        activePicId={tripPics.activePicId}
        itinerary={data.trip.itinerary}
        onClose={tripPics.closePic}
        onStep={tripPics.stepPic}
        onRemove={tripPics.removePic}
        onFocusMap={focusPic}
      />
    </div>
  );
}
