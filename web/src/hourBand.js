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

export function haversineNm(lat1, lon1, lat2, lon2) {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a)) * 0.539957;
}

export const SAN_PEDRO_PORT = PORT;
export const HERMOSA_HOTEL = { lat: 33.8553, lon: -118.3907 };

const NEXT_STOP_BY_DAY = {
  4: { id: 'cabo', name: 'Cabo San Lucas', lat: 22.88, lon: -109.908 },
  5: { id: 'cabo', name: 'Cabo San Lucas', lat: 22.88, lon: -109.908 },
  6: { id: 'mazatlan', name: 'Mazatlán', lat: 23.197, lon: -106.423 },
  7: { id: 'pv', name: 'Puerto Vallarta', lat: 20.6534, lon: -105.239 },
  8: { id: 'la', name: 'San Pedro', lat: 33.749, lon: -118.2775 },
  9: { id: 'la', name: 'San Pedro', lat: 33.749, lon: -118.2775 },
};

export function embarkState(ais, wallMinutes = 0) {
  const hasAis = ais?.lat != null && ais?.lon != null;
  const nmToPort = hasAis ? haversineNm(ais.lat, ais.lon, PORT.lat, PORT.lon) : null;
  const sog = Number(ais?.sog ?? 0);
  const alongside = nmToPort != null && nmToPort <= 0.45 && sog < 1.5;
  // Never declare departed from wall-clock time alone; require live AIS movement or distance from berth.
  const departed =
    nmToPort != null
      ? wallMinutes >= 13 * 60 && !alongside && (nmToPort > 0.45 || sog >= 1.8)
      : false;
  return { hasAis, nmToPort, sog, alongside, departed };
}

export function sailAwayWindow({ active, ais, now = new Date(), days = [] }) {
  if (!active) {
    return { active: false, stage: 'idle', preferredCamId: 'encore-bow', rotationIds: ['encore-bow'] };
  }
  const clock = itineraryClock(days, active);
  const wall = wallParts(now, clock.tz);
  const mins = wall.minutes;

  if (active.phase === 'embarkation') {
    const eb = embarkState(ais, mins);
    const inWatchClock = mins >= 15 * 60 + 30 && mins < 17 * 60;
    if (eb.departed) {
      if (eb.nmToPort != null && eb.nmToPort <= 2.8) {
        return {
          active: true,
          stage: 'channel',
          preferredCamId: 'port-la-main',
          rotationIds: ['port-la-main', 'encore-bow'],
        };
      }
      if (eb.nmToPort != null && eb.nmToPort <= 6.0) {
        return {
          active: true,
          stage: 'gate',
          preferredCamId: 'encore-bow',
          rotationIds: ['encore-bow', 'port-la-main'],
        };
      }
      return {
        active: false,
        stage: 'clear',
        preferredCamId: 'encore-bow',
        rotationIds: ['encore-bow'],
      };
    }
    if (inWatchClock) {
      return {
        active: true,
        stage: 'standby',
        preferredCamId: 'port-la-main',
        rotationIds: ['port-la-main', 'encore-bow'],
      };
    }
    return {
      active: false,
      stage: 'idle',
      preferredCamId: 'encore-bow',
      rotationIds: ['encore-bow', 'port-la-main'],
    };
  }

  if (active.phase === 'disembarkation') {
    return {
      active: mins >= 6 * 60 && mins <= 9 * 60,
      stage: 'idle',
      preferredCamId: 'port-la-main',
      rotationIds: ['port-la-main', 'encore-bow'],
    };
  }

  if (active.day === 5) {
    return {
      active: false,
      stage: 'idle',
      preferredCamId: 'cabo-medano',
      rotationIds: ['cabo-medano', 'encore-bow'],
    };
  }

  return {
    active: false,
    stage: 'idle',
    preferredCamId: 'encore-bow',
    rotationIds: ['encore-bow'],
  };
}

export function portIdForDay(day) {
  if (!day) return 'hermosa';
  if (day.day <= 2) return 'hermosa';
  if (day.day === 3 || day.day === 10) return 'la';
  if (day.day === 5) return 'cabo';
  if (day.day === 6) return 'mazatlan';
  if (day.day === 7) return 'pv';
  if (day.day === 4) return 'cabo';
  return 'la';
}

export function resolveActiveDay(trip, now = new Date()) {
  const days = trip?.itinerary || [];
  const base = trip?.active_day || days[0] || null;
  if (!days.length) return base;
  // Exact same UTC-8 date math as collector/collect.py get_active_day (timezone-independent).
  const pstDate = new Date(now.getTime() - 8 * 3600000).toISOString().slice(0, 10);
  if (base?.date && pstDate > base.date) {
    const hit = days.find((d) => d.date === pstDate);
    if (hit) return hit;
    if (pstDate > days[days.length - 1].date) return days[days.length - 1];
  }
  return base;
}

export function youAreHereState(data, now = new Date()) {
  const active = resolveActiveDay(data?.trip, now);
  const days = data?.trip?.itinerary || [];
  const ais = data?.ship?.ais || {};
  const hasAis = ais.lat != null && ais.lon != null;
  const clock = itineraryClock(days, active);
  const wall = wallParts(now, clock.tz);

  if (!active || active.phase === 'pre-cruise') {
    const nmHotel = hasAis
      ? Math.round(haversineNm(ais.lat, ais.lon, HERMOSA_HOTEL.lat, HERMOSA_HOTEL.lon))
      : Math.round((data?.trip?.ship_to_family_km || 0) * 0.539957);
    return {
      target: 'port',
      portId: 'hermosa',
      lat: HERMOSA_HOTEL.lat,
      lon: HERMOSA_HOTEL.lon,
      label: 'Heather & Dan',
      sub: '* estimated location based on itinerary',
      defaultPortId: 'hermosa',
      defaultCamId: 'encore-bow',
      initialFocus: { type: 'bight', instant: true },
      shipSubline: `${nmHotel} nautical miles from Heather and Dan`,
    };
  }

  if (active.phase === 'embarkation') {
    const eb = embarkState(ais, wall.minutes);
    if (eb.departed && hasAis) {
      const distTxt =
        eb.nmToPort < 2.5
          ? 'moving down the Main Channel'
          : `${Math.max(1, Math.round(eb.nmToPort))} nm out from San Pedro`;
      return {
        target: 'ship',
        portId: null,
        lat: ais.lat,
        lon: ais.lon,
        label: 'Heather & Dan',
        sub: '* aboard Norwegian Encore · live AIS',
        defaultPortId: 'la',
        defaultCamId: eb.nmToPort <= 2.8 ? 'port-la-main' : 'encore-bow',
        initialFocus: eb.nmToPort <= 45 ? { type: 'bight', instant: true } : { type: 'ship' },
        shipSubline: `Heather and Dan aboard · ${distTxt}`,
      };
    }
    const shipSubline = eb.alongside
      ? 'Alongside at Berth 91–93 · Sails 4:00 PM PST'
      : eb.nmToPort != null
        ? `${Math.round(eb.nmToPort)} nautical miles to San Pedro berth`
        : 'World Cruise Center · San Pedro';
    return {
      target: 'port',
      portId: 'la',
      lat: PORT.lat,
      lon: PORT.lon,
      label: 'Heather & Dan',
      sub:
        wall.minutes < 12 * 60
          ? '* boarding later today · all aboard by 3:00 PM · estimated'
          : wall.minutes < 15 * 60
            ? '* boarding window · all aboard by 3:00 PM · estimated'
            : '* all aboard · sails 4:00 PM',
      defaultPortId: 'la',
      defaultCamId: 'port-la-main',
      initialFocus: { type: 'bight', instant: true },
      shipSubline,
    };
  }

  if (active.phase === 'disembarkation') {
    const nmPort = hasAis ? Math.round(haversineNm(ais.lat, ais.lon, PORT.lat, PORT.lon)) : 0;
    return {
      target: 'port',
      portId: 'la',
      lat: PORT.lat,
      lon: PORT.lon,
      label: 'Heather & Dan',
      sub: '* arrival day · World Cruise Center',
      defaultPortId: 'la',
      defaultCamId: 'port-la-main',
      initialFocus: { type: 'bight', instant: true },
      shipSubline: nmPort > 2 ? `${nmPort} nm to San Pedro berth` : 'Back at World Cruise Center · Heading home',
    };
  }

  const stop = NEXT_STOP_BY_DAY[active.day] || { id: 'la', name: 'San Pedro', lat: PORT.lat, lon: PORT.lon };
  const nmStop = hasAis ? Math.round(haversineNm(ais.lat, ais.lon, stop.lat, stop.lon)) : null;
  const atPort = active.phase === 'port' && nmStop != null && nmStop <= 3;
  const shipSubline = hasAis
    ? atPort
      ? `Heather and Dan aboard · At ${stop.name}`
      : `Heather and Dan aboard · ${nmStop} nm to ${stop.name}`
    : 'Heather and Dan aboard';

  if (hasAis) {
    return {
      target: 'ship',
      portId: active.phase === 'port' ? stop.id : null,
      lat: ais.lat,
      lon: ais.lon,
      label: 'Heather & Dan',
      sub: '* aboard Norwegian Encore · live AIS',
      defaultPortId: stop.id,
      defaultCamId: active.day === 5 ? 'cabo-medano' : 'encore-bow',
      initialFocus: active.phase === 'port' ? { type: 'place', lat: active.lat, lon: active.lon } : { type: 'ship' },
      shipSubline,
    };
  }

  return {
    target: active.phase === 'port' ? 'port' : 'coords',
    portId: active.phase === 'port' ? stop.id : null,
    lat: active.lat,
    lon: active.lon,
    label: 'Heather & Dan',
    sub: '* estimated location based on itinerary',
    defaultPortId: stop.id,
    defaultCamId: active.day === 5 ? 'cabo-medano' : 'encore-bow',
    initialFocus: active.phase === 'port' ? { type: 'place', lat: active.lat, lon: active.lon } : { type: 'route' },
    shipSubline,
  };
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
    const eb = embarkState(ais, mins);
    const setTxt = sun?.setLabel || '4:44 PM';
    const light = sun?.setMin > 16 * 60 ? ` Sail-away at 4:00 PM is in daylight; sunset is ${setTxt}.` : '';
    if (eb.departed) {
      const spd = eb.sog >= 0.8 ? ` at ${eb.sog.toFixed(1)} kn` : '';
      if (eb.nmToPort != null && eb.nmToPort <= 1.6) {
        return `Sailing now — Encore is moving down the Main Channel past the Vincent Thomas Bridge and USS Iowa${spd}. Sunset is ${setTxt}.`;
      }
      if (eb.nmToPort != null && eb.nmToPort <= 3.5) {
        return `Heading out through Angels Gate into the San Pedro Channel${spd}. ${sun && mins >= sun.setMin ? `Sunset was ${setTxt}.` : `Sunset over the water is ${setTxt}.`}`;
      }
      if (sun && mins < sun.setMin) {
        return `Clear of Los Angeles Harbor${spd}, bound south toward Cabo San Lucas — sunset over the Pacific at ${setTxt}.`;
      }
      return `Underway south past Catalina Island${spd} on the first night at sea.`;
    }
    if (eb.alongside) {
      if (mins >= 16 * 60 + 5) {
        return `Past 4:00 PM and still alongside at Berth 91–93 on the latest ship report — watching the Main Channel camera for pushback. Sunset is ${setTxt}.`;
      }
      if (mins >= 15 * 60 + 30) {
        return `Sail-away watch — Encore is at Berth 91–93 preparing for her 4:00 PM departure down the Main Channel. Sunset is ${setTxt}.`;
      }
      if (mins >= 15 * 60) {
        return `All aboard at the World Cruise Center. Encore casts off at 4:00 PM in daylight; sunset is ${setTxt}.`;
      }
      const who =
        mins < 12 * 60
          ? ' Heather and Dan board later today; everyone is aboard by 3:00 PM.'
          : ' Boarding is under way; everyone is aboard by 3:00 PM.';
      return `Encore is alongside at the World Cruise Center.${who}${light} ${gate}`.trim();
    }
    if (eb.hasAis) {
      return `${shipMiles(ais)} Scheduled alongside 7:00 AM.${mins >= 7 * 60 ? light : ''} ${gate}`.trim();
    }
    if (mins < 7 * 60) return `${shipMiles(ais)} Alongside is 7:00 AM. ${gate}`.trim();
    if (mins < 16 * 60) return `Scheduled alongside since 7:00 AM.${light} ${gate}`.trim();
    return `Scheduled 4:00 PM sail-away from San Pedro. ${sun ? `Sunset ${mins >= sun.setMin ? 'was' : 'is'} ${sun.setLabel}.` : ''}`.trim();
  }

  return `${active.location}. ${active.port_time}.`;
}
