import { MapPin } from 'lucide-react';
import { nearbyFor } from '../nearby';
import { embarkState, itineraryClock, resolveActiveDay, wallParts } from '../hourBand.js';

const SKY = {
  0: 'clear',
  1: 'mainly clear',
  2: 'partly cloudy',
  3: 'overcast',
  45: 'fog',
  48: 'fog',
  51: 'light drizzle',
  61: 'light rain',
  63: 'rain',
  65: 'heavy rain',
  80: 'showers',
  95: 'thunderstorms',
};
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

function compass(deg) {
  if (deg == null) return '';
  return COMPASS[Math.round(deg / 22.5) % 16];
}

function niceDay(dateStr) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/Los_Angeles',
  }).format(new Date(`${dateStr}T20:00:00Z`));
}

function clockFromLocal(stamp) {
  const match = String(stamp || '').match(/(\d{2}):(\d{2})/);
  if (!match) return '';
  let hour = Number(match[1]);
  const ap = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12 || 12;
  return `${hour}:${match[2]} ${ap}`;
}

function seaLine(rating) {
  if (rating === 'ROUGH') return 'Rough water in the bubble.';
  if (rating === 'MODERATE') return 'A little motion on the water.';
  return 'Easy water.';
}

function sunFacts(daily, date) {
  const idx = daily?.time?.indexOf(date);
  if (idx == null || idx < 0) return null;
  const sunset = daily.sunset?.[idx];
  const sunrise = daily.sunrise?.[idx];
  if (!sunset) return null;
  const setMin = Number(sunset.slice(11, 13)) * 60 + Number(sunset.slice(14, 16));
  return {
    rise: clockFromLocal(sunrise),
    set: clockFromLocal(sunset),
    beforeSail: setMin > 16 * 60,
  };
}

function marineLine(periods, day) {
  if (!periods?.length || !day) return null;
  if (day.phase === 'pre-cruise') {
    return periods.find((p) => p.name === 'Today')?.text || null;
  }
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Los_Angeles' })
    .format(new Date(`${day.date}T20:00:00Z`));
  return periods.find((p) => p.name === weekday)?.text || periods.find((p) => p.name === 'Today')?.text || null;
}

function shortMarine(text) {
  if (!text) return null;
  return String(text).split(/Wave Detail:/i)[0].replace(/\s+/g, ' ').trim();
}

function shipCloseLine(ais, wallMinutes = 0) {
  if (ais?.lat == null || ais?.lon == null) return null;
  const eb = embarkState(ais, wallMinutes);
  const aisEta = ais.eta ? `AIS ETA ${ais.eta}` : 'no AIS ETA posted';
  if (eb.departed) {
    return `Underway from San Pedro${eb.sog >= 1 ? ` at ${eb.sog} kn` : ''}, ${Math.max(1, Math.round(eb.nmToPort))} nm from the berth.`;
  }
  if (eb.alongside) {
    return 'Alongside at the World Cruise Center (Berths 91–93). Scheduled 4:00 PM sail-away.';
  }
  const nm = eb.nmToPort;
  const sog = eb.sog;
  if (sog > 1) {
    const hours = nm / sog;
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return `${Math.round(nm)} nm out, about ${h}h ${String(m).padStart(2, '0')}m at ${sog} kn. ${aisEta}. Scheduled alongside 7:00 AM.`;
  }
  return `${Math.round(nm)} nm out. She is not making way. ${aisEta}. Scheduled alongside 7:00 AM.`;
}

function sightsFor(day, ctx) {
  const lines = [];
  if (!day) return lines;
  const sun = sunFacts(ctx.daily, day.date);
  const marine = shortMarine(marineLine(ctx.senses?.marine, day));
  const isLiveDay = day.date === ctx.activeDate;
  if (day.phase === 'pre-cruise') {
    const quake = [];
    if (ctx.pulse?.latest) {
      quake.push(
        `Latest M${ctx.pulse.latest.mag.toFixed(1)}, ${ctx.pulse.latest.dist_hotel_mi} mi ${ctx.pulse.latest.bearing_from_hotel}`
      );
    }
    if (ctx.mainshock) {
      quake.push(`Largest M${ctx.mainshock.mag.toFixed(1)} at ${ctx.mainshock.dist_hotel_mi} mi. Tsunami clear`);
    }
    if (quake.length) lines.push(`${quake.join('. ')}.`);
    if (marine) lines.push(marine);
    for (const alert of ctx.alerts || []) {
      if (alert.expires && Date.parse(alert.expires) <= ctx.nowMs) continue;
      if (/surf|beach|wind|flood/i.test(`${alert.event} ${alert.headline}`)) {
        lines.push(alert.event || alert.headline);
      }
    }
    if (sun) lines.push(`Sunrise ${sun.rise}. Sunset ${sun.set} over the water.`);
  } else if (day.phase === 'embarkation') {
    lines.push('Sail-away looks across the channel toward the Vincent Thomas Bridge.');
    if (sun) {
      lines.push(
        sun.beforeSail
          ? `Sunset is ${sun.set}. The 4:00 PM sail-away leaves the harbor in daylight, sun low in the west.`
          : `Sunset is ${sun.set}, before the 4:00 PM sail-away.`
      );
    }
    const current = ctx.senses?.current;
    if (current) {
      const speed = Math.abs(current.velocity_kn).toFixed(1);
      const article = current.flow === 'ebb' ? 'an' : 'a';
      lines.push(`At 4:00 PM Queens Gate is ${article} ${current.flow}, about ${speed} kn.`);
    }
    const close = shipCloseLine(ctx.ais, isLiveDay ? ctx.wallMinutes : 0);
    if (close) lines.push(close);
    if (ctx.mainshock?.dist_port_mi != null) {
      lines.push(`Those quakes are ${ctx.mainshock.dist_port_mi} mi from the terminal, off Hermosa Beach.`);
    }
    if (marine) lines.push(marine);
  } else if (day.phase === 'at-sea') {
    lines.push('Open Pacific around the ship. The sight is the sea itself.');
    if (marine) lines.push(marine);
  } else {
    lines.push(`${day.location}. ${day.port_time}.`);
    if (marine) lines.push(marine);
  }
  return lines;
}

function conditionsFor(day, forecast, live, senses) {
  const lines = [];
  const now = [];
  if (live?.weather) {
    const wx = live.weather;
    const sky = SKY[wx.weather_code] || 'coastal sky';
    now.push(
      `${wx.temperature_2m?.toFixed(0) ?? '—'}°F, feels ${wx.apparent_temperature?.toFixed(0) ?? '—'}°, ${sky}. Wind ${wx.wind_speed_10m?.toFixed(0) ?? '—'} mph ${compass(wx.wind_direction_10m) || ''}`.trim()
    );
  }
  if (live?.marine) {
    const sea = live.marine;
    now.push(`Waves ${sea.wave_height?.toFixed(0) ?? '—'} ft, water ${sea.sea_surface_temp_f ?? '—'}°F`);
  }
  if (day?.phase === 'pre-cruise' && senses?.air) {
    now.push(`Air ${String(senses.air.category || '').toLowerCase()}${senses.air.us_aqi != null ? ` ${senses.air.us_aqi}` : ''}`);
  }
  if (now.length) lines.push(now.join('. ') + '.');
  const beach = senses?.tide?.beach;
  if (day?.phase === 'pre-cruise' && beach?.next_high) {
    const high = `High tide ${beach.next_high.ft} ft at ${clockFromLocal(beach.next_high.time)}`;
    const low = beach.next_low ? `, low ${beach.next_low.ft} ft at ${clockFromLocal(beach.next_low.time)}` : '';
    lines.push(`${high}${low}.`);
  }
  const harbor = senses?.tide?.harbor;
  if (day?.phase === 'embarkation' && harbor) {
    const parts = [];
    if (harbor.at_0700) parts.push(`7:00 AM ${harbor.at_0700.ft} ft`);
    if (harbor.at_1600) parts.push(`4:00 PM ${harbor.at_1600.ft} ft`);
    if (parts.length) lines.push(`Harbor water ${parts.join(', ')}.`);
  }
  if (forecast) {
    const high = forecast.temp_max_f != null ? Math.round(forecast.temp_max_f) : '—';
    const low = forecast.temp_min_f != null ? Math.round(forecast.temp_min_f) : '—';
    const wind = forecast.wind_max_mph != null ? Math.round(forecast.wind_max_mph) : '—';
    const gust = forecast.gust_max_mph != null ? Math.round(forecast.gust_max_mph) : '—';
    const waves = forecast.wave_max_ft != null ? forecast.wave_max_ft.toFixed(1) : '—';
    const rain = forecast.precip_prob != null ? forecast.precip_prob : '—';
    lines.push(`${low}–${high}°F expected, wind ${wind} mph, waves ${waves} ft, rain ${rain}%. ${seaLine(forecast.sea_rating)}`);
  }
  return lines;
}

function Nearby({ day }) {
  const pack = nearbyFor(day?.date);
  if (!pack) return null;
  return (
    <article className="bubble-day nearby story-walk">
      <div className="card-title">{pack.kicker}</div>
      <p className="nearby-note">{pack.note}</p>
      {pack.items.length > 0 && (
        <ul className="nearby-list">
          {pack.items.map((item) => (
            <li key={item.title}>
              <span className="k">{item.tag}</span>
              <p>
                <span className="nearby-title">{item.title}.</span> {item.detail}
                {item.href && (
                  <>
                    {' '}
                    <a href={item.href} target="_blank" rel="noreferrer">
                      {item.link || 'Details'}
                    </a>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function BubbleDay({ kicker, day, forecast, live, sights, conditions, onShow }) {
  if (!day) return null;
  return (
    <article className={`bubble-day story-${kicker === 'Tomorrow' ? 'tomorrow next' : 'today'}`}>
      <div className="bubble-top">
        <div className="card-title">
          <MapPin size={12} /> {kicker} · {niceDay(day.date)}
        </div>
        <button type="button" className="text-link" onClick={onShow}>
          Map
        </button>
      </div>
      <p className="bubble-place">
        {day.location}
        <span>{day.port_time}</span>
      </p>
      <div className="bubble-block">
        <div className="k">Sights</div>
        <ul>
          {sights.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <div className="bubble-block">
        <div className="k">Conditions</div>
        <ul>
          {conditions.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    </article>
  );
}

export default function BubbleBoard({ data, pulse, now = new Date(), onShow, children }) {
  const days = data.trip?.itinerary || [];
  const active = resolveActiveDay(data.trip, now);
  const idx = days.findIndex((d) => d.date === active?.date);
  const today = (idx >= 0 ? days[idx] : active) || null;
  const tomorrow = idx >= 0 ? days[idx + 1] : null;
  const forecast = (date) => (data.predictive_path || []).find((leg) => leg.date === date);
  const clock = itineraryClock(days, active);
  const wall = wallParts(now, clock.tz);
  const ctx = {
    pulse,
    alerts: data.alerts,
    mainshock: data.earthquakes?.geometry?.mainshock,
    daily: data.family_conditions?.daily,
    senses: data.senses,
    ais: data.ship?.ais,
    activeDate: active?.date,
    wallMinutes: wall.minutes,
    nowMs: now.getTime(),
  };

  return (
    <section className="story-grid" aria-label="Heather and Dan bubble">
      <div className="bubble-lead">
        <div className="card-title">Heather &amp; Dan</div>
      </div>
      <BubbleDay
        kicker="Today"
        day={today}
        sights={sightsFor(today, ctx)}
        conditions={conditionsFor(today, forecast(today?.date), data.family_conditions, data.senses)}
        onShow={() => onShow(today)}
      />
      <Nearby day={today} />
      <BubbleDay
        kicker="Tomorrow"
        day={tomorrow}
        sights={sightsFor(tomorrow, ctx)}
        conditions={conditionsFor(tomorrow, forecast(tomorrow?.date), null, data.senses)}
        onShow={() => onShow(tomorrow)}
      />
      {children}
    </section>
  );
}
