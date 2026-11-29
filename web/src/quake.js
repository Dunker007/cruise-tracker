export const HOTEL = { lat: 33.8553, lon: -118.3907, name: 'Holiday Inn Express Hermosa Beach' };
export const PORT = { lat: 33.749, lon: -118.2775, name: 'Port of LA World Cruise Center' };

export const USGS_LOCAL_URL =
  'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson' +
  '&starttime=2026-11-27T00:00:00&latitude=33.8553&longitude=-118.3907' +
  '&maxradiuskm=50&minmagnitude=1.5&eventtype=earthquake&orderby=time&limit=500';

export const USGS_CORRIDOR_URL =
  'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson' +
  '&starttime=2026-11-27T00:00:00&minlatitude=18&maxlatitude=36' +
  '&minlongitude=-121&maxlongitude=-103&minmagnitude=1.5&orderby=time&limit=500';

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)) * 10) / 10;
}

function bearingDeg(lat1, lon1, lat2, lon2) {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return Math.round((((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360);
}

function minDistToRoute(lat, lon, route) {
  let best = 999999;
  let pt = route[0];
  for (let i = 0; i < route.length - 1; i += 1) {
    const [lat1, lon1] = route[i];
    const [lat2, lon2] = route[i + 1];
    for (let step = 0; step <= 10; step += 1) {
      const t = step / 10;
      const slat = lat1 + (lat2 - lat1) * t;
      const slon = lon1 + (lon2 - lon1) * t;
      const d = haversineKm(lat, lon, slat, slon);
      if (d < best) {
        best = d;
        pt = [Math.round(slat * 10000) / 10000, Math.round(slon * 10000) / 10000];
      }
    }
  }
  return { km: Math.round(best * 10) / 10, pt };
}

export function ageLabel(timeMs, nowMs) {
  if (!timeMs) return '—';
  const sec = Math.max(0, Math.floor((nowMs - timeMs) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `${hr}h ${min % 60}m ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ${hr % 24}h ago`;
}

export function featureToQuake(feature) {
  const coords = feature?.geometry?.coordinates;
  if (!coords) return null;
  const p = feature.properties || {};
  const [qlon, qlat, depth] = coords;
  const types = String(p.types || '');
  return {
    id: feature.id,
    mag: Number((p.mag || 0).toFixed(2)),
    place: p.place || 'Unknown',
    time_ms: p.time,
    time_iso: p.time ? new Date(p.time).toISOString().replace(/\.\d{3}Z$/, 'Z') : '',
    lat: Number(Number(qlat).toFixed(4)),
    lon: Number(Number(qlon).toFixed(4)),
    depth_km: Number((depth || 0).toFixed(1)),
    tsunami: p.tsunami || 0,
    felt: p.felt,
    cdi: p.cdi,
    mmi: p.mmi,
    pager_alert: p.alert,
    shakealert: types.includes('shake-alert'),
    url: p.url,
  };
}

function enrichQuake(q, refs) {
  const dHotel = haversineKm(HOTEL.lat, HOTEL.lon, q.lat, q.lon);
  const dPort = haversineKm(PORT.lat, PORT.lon, q.lat, q.lon);
  const brg = bearingDeg(HOTEL.lat, HOTEL.lon, q.lat, q.lon);
  let distRouteKm = q.dist_route_km ?? null;
  let closest = q.closest_route_pt ?? null;
  if (refs.route?.length > 1) {
    const hit = minDistToRoute(q.lat, q.lon, refs.route);
    distRouteKm = hit.km;
    closest = hit.pt;
  }
  const family = refs.family || HOTEL;
  const dShip = refs.ship ? haversineKm(refs.ship.lat, refs.ship.lon, q.lat, q.lon) : q.dist_ship_km;
  return {
    ...q,
    dist_family_km: haversineKm(family.lat, family.lon, q.lat, q.lon),
    dist_hotel_km: dHotel,
    dist_hotel_mi: Math.round(dHotel * 0.621371 * 10) / 10,
    bearing_from_hotel: `${COMPASS[Math.round(brg / 22.5) % 16]} (${brg}°)`,
    dist_port_km: dPort,
    dist_port_mi: Math.round(dPort * 0.621371 * 10) / 10,
    dist_route_km: distRouteKm,
    dist_route_mi: distRouteKm == null ? q.dist_route_mi : Math.round(distRouteKm * 0.621371 * 10) / 10,
    closest_route_pt: closest,
    dist_ship_km: dShip,
  };
}

function mergeQuakeLists(existing, incoming) {
  const map = new Map();
  for (const q of existing || []) {
    if (q?.id) map.set(q.id, q);
  }
  for (const q of incoming) {
    if (!q?.id) continue;
    const prev = map.get(q.id) || {};
    const next = { ...prev };
    for (const [key, value] of Object.entries(q)) {
      if (value !== null && value !== undefined) next[key] = value;
    }
    map.set(q.id, next);
  }
  return [...map.values()];
}

export function rebuildEarthquakeBlock(all, refs) {
  const enriched = all.filter((q) => Number.isFinite(q.lat) && Number.isFinite(q.lon)).map((q) => enrichQuake(q, refs));
  const byMag = [...enriched].sort((a, b) => b.mag - a.mag);
  const nearest = [...enriched].sort((a, b) => a.dist_hotel_km - b.dist_hotel_km);
  const byTime = (a, b) => (b.time_ms || 0) - (a.time_ms || 0);
  const near15 = enriched.filter((q) => q.dist_hotel_km <= 15);
  const near30 = enriched.filter((q) => q.dist_hotel_km <= 30);
  const near50 = enriched.filter((q) => q.dist_hotel_km <= 50);
  const mainshock = byMag[0] || null;
  const daily = {};
  for (const q of enriched) {
    const key = q.time_ms
      ? new Date(q.time_ms - 8 * 3600000).toISOString().slice(0, 10)
      : (q.time_iso || '').slice(0, 10);
    if (!key) continue;
    const bucket = daily[key] || { date: key, count: 0, max_mag: 0 };
    bucket.count += 1;
    if (q.mag > bucket.max_mag) bucket.max_mag = q.mag;
    daily[key] = bucket;
  }
  return {
    total_corridor: enriched.length,
    max_mag: byMag[0]?.mag ?? 0,
    strongest: byMag.slice(0, 20),
    nearest: nearest.slice(0, 20),
    geometry: mainshock
      ? {
          mainshock,
          hotel: HOTEL,
          port: PORT,
          closest_route_pt: mainshock.closest_route_pt,
          within_15km_hotel: near15.length,
          within_30km_hotel: near30.length,
          within_50km_hotel: near50.length,
          hotel_swarm_list: [...near30].sort(byTime),
        }
      : null,
    daily: Object.keys(daily).sort().map((key) => daily[key]),
    all: enriched,
    error: null,
  };
}

export function applyUsgsFeatures(prev, features) {
  const incoming = (features || []).map(featureToQuake).filter(Boolean);
  const merged = mergeQuakeLists(prev.earthquakes?.all || [], incoming);
  const refs = {
    family: prev.trip?.family_coords,
    ship: prev.ship?.ais?.lat != null ? { lat: prev.ship.ais.lat, lon: prev.ship.ais.lon } : null,
    route: prev.trip?.route_waypoints,
  };
  return { ...prev, earthquakes: rebuildEarthquakeBlock(merged, refs) };
}

export function quakeZone(quakes) {
  const local = (quakes || []).filter(
    (q) => Number.isFinite(q.lat) && Number.isFinite(q.lon) && haversineKm(HOTEL.lat, HOTEL.lon, q.lat, q.lon) <= 20
  );
  if (local.length < 3) return null;
  const lat = local.reduce((sum, q) => sum + q.lat, 0) / local.length;
  const lon = local.reduce((sum, q) => sum + q.lon, 0) / local.length;
  let maxKm = 0;
  for (const q of local) maxKm = Math.max(maxKm, haversineKm(lat, lon, q.lat, q.lon));
  return {
    lat,
    lon,
    radiusM: Math.round((maxKm + 0.7) * 1000),
    count: local.length,
  };
}

export function swarmPulse(quakes, nowMs) {
  const local = (quakes || []).filter((q) => (q.dist_hotel_km ?? 999) <= 30);
  const within = (ms) => local.filter((q) => nowMs - (q.time_ms || 0) <= ms && (q.time_ms || 0) <= nowMs);
  const h1 = within(3600000);
  const h6 = within(6 * 3600000);
  const h24 = within(24 * 3600000);
  const recent = [...local].sort((a, b) => (b.time_ms || 0) - (a.time_ms || 0));
  const latest = recent[0] || null;
  const hours = [];
  for (let i = 23; i >= 0; i -= 1) {
    const start = nowMs - (i + 1) * 3600000;
    const end = nowMs - i * 3600000;
    const bucket = local.filter((q) => q.time_ms >= start && (i === 0 ? q.time_ms <= nowMs : q.time_ms < end));
    hours.push({
      count: bucket.length,
      max: bucket.reduce((m, q) => Math.max(m, q.mag), 0),
    });
  }
  return {
    localCount: local.length,
    h1,
    h6,
    h24,
    latest,
    recent: recent.slice(0, 6),
    m3: local.filter((q) => q.mag >= 3).length,
    felt: local.reduce((sum, q) => sum + (Number(q.felt) || 0), 0),
    tsunami: local.some((q) => q.tsunami),
    hours,
    active: Boolean(latest && nowMs - latest.time_ms < 6 * 3600000),
  };
}
