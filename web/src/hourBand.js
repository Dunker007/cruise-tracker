// One line for this hour, on the clock printed for the active itinerary day.

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;
const OBLIQUITY = RAD * 23.4397;
const PORT = { lat: 33.749, lon: -118.2775 };
const ZONES = [
  { re: /\bPST\b/, tz: 'America/Los_Angeles', tag: 'PST' },
  { re: /\bMST\b/, tz: 'America/Phoenix', tag: 'MST' },
  { re: /\bCST\b/, tz: 'America/Mexico_City', tag: 'CST' },
];

export function itineraryClock(days, active) {
  let clock = { tz: 'America/Los_Angeles', tag: 'PST' };
  for (const day of days || []) {
    const hit = ZONES.find((zone) => zone.re.test(day.port_time || ''));
    if (hit) clock = { tz: hit.tz, tag: hit.tag };
    if (active && (day.day === active.day || day.date === active.date)) break;
  }
  return clock;
}

export function wallParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((part) => [part.type, part.value]));
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: hour * 60 + Number(parts.minute),
  };
}

function compass(deg) {
  if (deg == null || Number.isNaN(deg)) return '';
  return COMPASS[Math.round(deg / 22.5) % 16];
}

function toDays(date) {
  return date.valueOf() / DAY_MS - 0.5 + J1970 - J2000;
}

function sunCoords(days) {
  const anomaly = RAD * (357.5291 + 0.98560028 * days);
  const center = RAD * (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
  const longitude = anomaly + center + RAD * 102.9372 + Math.PI;
  return {
    dec: Math.asin(Math.sin(longitude) * Math.sin(OBLIQUITY)),
    ra: Math.atan2(Math.sin(longitude) * Math.cos(OBLIQUITY), Math.cos(longitude)),
  };
}

export function sunAzimuthDeg(date, lat, lon) {
  const days = toDays(date);
  const coords = sunCoords(days);
  const hourAngle = RAD * (280.16 + 360.9856235 * days) - -lon * RAD - coords.ra;
  const azimuth = Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(lat * RAD) - Math.tan(coords.dec) * Math.cos(lat * RAD),
  );
  // The raw angle is measured from south toward the west. Compass bearing is from north.
  return (azimuth / RAD + 180 + 360) % 360;
}

function zonedInstant(dateStr, hhmm, timeZone) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = hhmm.split(':').map(Number);
  let utc = Date.UTC(year, month - 1, day, hour, minute);
  for (let i = 0; i < 4; i += 1) {
    const wall = wallParts(new Date(utc), timeZone);
    const [wy, wm, wd] = wall.date.split('-').map(Number);
    const got = Date.UTC(wy, wm - 1, wd, Math.floor(wall.minutes / 60), wall.minutes % 60);
    const want = Date.UTC(year, month - 1, day, hour, minute);
    if (got === want) break;
    utc += want - got;
  }
  return new Date(utc);
}

function clockLabel(minutes) {
  const hour24 = Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, '0');
  const hour = hour24 % 12 || 12;
  return `${hour}:${minute} ${hour24 >= 12 ? 'PM' : 'AM'}`;
}

function sunOn(daily, date) {
  const idx = daily?.time?.indexOf(date);
  if (idx == null || idx < 0) return null;
  const sunset = daily.sunset?.[idx];
  const sunrise = daily.sunrise?.[idx];
  if (!sunset) return null;
  const setHHMM = sunset.slice(11, 16);
  const riseHHMM = sunrise?.slice(11, 16) || '06:37';
  const setMin = Number(setHHMM.slice(0, 2)) * 60 + Number(setHHMM.slice(3, 5));
  const riseMin = Number(riseHHMM.slice(0, 2)) * 60 + Number(riseHHMM.slice(3, 5));
  return { setHHMM, riseHHMM, setMin, riseMin, setLabel: clockLabel(setMin), riseLabel: clockLabel(riseMin) };
}

function haversineNm(lat1, lon1, lat2, lon2) {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a)) * 0.539957;
}

function shipMiles(ais) {
  if (ais?.lat == null || ais?.lon == null) return 'The ship is still south of Los Angeles.';
  const nm = Math.round(haversineNm(ais.lat, ais.lon, PORT.lat, PORT.lon));
  const sog = Number(ais.sog);
  if (sog > 1) {
    const hours = nm / sog;
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return `The ship is ${nm} nautical miles out, about ${h}h ${String(m).padStart(2, '0')}m at ${sog} kn.`;
  }
  return `The ship is ${nm} nautical miles out and not making way.`;
}

function gateLine(current) {
  if (!current) return '';
  const speed = Math.abs(Number(current.velocity_kn)).toFixed(1);
  const article = current.flow === 'ebb' ? 'an' : 'a';
  return `At 4:00 PM Queens Gate is ${article} ${current.flow}, about ${speed} kn.`;
}

function quakeBit(pulse) {
  if (!pulse?.latest) return 'Offshore is quiet.';
  const mag = Number(pulse.latest.mag).toFixed(1);
  const dist = pulse.latest.dist_hotel_mi;
  const bearing = pulse.latest.bearing_from_hotel || '';
  return `Offshore quakes, latest M${mag}${dist != null ? ` about ${dist} mi ${bearing}` : ''}.`;
}

function sunsetBit(sun, bearing) {
  const way = bearing ? `, ${bearing}` : '';
  return `The sun sets over the water at ${sun.setLabel}${way}.`;
}

export function hourLine({ now, days, active, daily, alerts, pulse, ais, current }) {
  if (!active) return '';
  const clock = itineraryClock(days, active);
  const wall = wallParts(now, clock.tz);
  const sun = sunOn(daily, active.date || wall.date);
  const bearing = sun && active.lat != null
    ? compass(sunAzimuthDeg(zonedInstant(active.date, sun.setHHMM, clock.tz), active.lat, active.lon))
    : '';
  const surf = (alerts || []).find((alert) => /surf/i.test(alert.event || ''));
  const surfOn = Boolean(surf?.expires) && Date.parse(surf.expires) > now.getTime();
  const surfUntil = surf?.expires
    ? new Intl.DateTimeFormat('en-US', { timeZone: clock.tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(surf.expires))
    : '';
  const mins = wall.minutes;

  if (active.phase === 'pre-cruise') {
    if (sun && mins < sun.riseMin) {
      return `Quiet at the hotel. Sunrise ${sun.riseLabel}. ${shipMiles(ais)}`;
    }
    if (surfOn) {
      return `High surf advisory until ${surfUntil}. ${sun ? sunsetBit(sun, bearing) : ''}`.trim();
    }
    if (sun && mins < sun.setMin) {
      return `The surf advisory has lifted. ${sunsetBit(sun, bearing)} The pier is a short walk west.`;
    }
    return `${quakeBit(pulse)} ${shipMiles(ais)} Pier Ave and the Comedy & Magic Club, 1018 Hermosa Ave, are a walk from the hotel.`;
  }

  if (active.phase === 'embarkation') {
    const gate = gateLine(current);
    if (mins < 7 * 60) return `${shipMiles(ais)} Alongside is 7:00 AM. ${gate}`.trim();
    if (mins < 16 * 60) {
      const light = sun?.setMin > 16 * 60 ? ` Sail-away at 4:00 PM is still daylight, sunset ${sun.setLabel}.` : '';
      return `Alongside since 7:00 AM.${light} ${gate}`.trim();
    }
    return `Away from the dock. ${sun ? `Sunset was ${sun.setLabel}.` : ''} ${shipMiles(ais)}`.trim();
  }

  return `${active.location}. ${active.port_time}.`;
}
