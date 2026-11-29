import { MapPin } from 'lucide-react';
import { nearbyFor } from '../nearby';

const PORT = { lat: 33.749, lon: -118.2775 };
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

function haversineNm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(a));
  return km * 0.539957;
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

function shipCloseLine(ais) {
  if (ais?.lat == null || ais?.lon == null) return null;
  const nm = haversineNm(ais.lat, ais.lon, PORT.lat, PORT.lon);
  const sog = Number(ais.sog);
  const miles = `${Math.round(nm)} nautical miles from the World Cruise Center`;
  const aisEta = ais.eta ? `AIS ETA ${ais.eta}` : 'no AIS ETA posted';
  if (sog > 1) {
    const hours = nm / sog;
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return `${miles}. At ${sog} kn that is about ${h}h ${String(m).padStart(2, '0')}m. ${aisEta}. Scheduled alongside 7:00 AM PST.`;
  }
  return `${miles}. She is not making way, so speed does not give an arrival time. ${aisEta}. Scheduled alongside 7:00 AM PST.`;
}

function sightsFor(day, ctx) {
  const lines = [];
  if (!day) return lines;
  const sun = sunFacts(ctx.daily, day.date);
  const marine = marineLine(ctx.senses?.marine, day);
  if (day.phase === 'pre-cruise') {
    if (ctx.pulse?.latest) {
      lines.push(
        `Quakes about ${ctx.pulse.latest.dist_hotel_mi} mi ${ctx.pulse.latest.bearing_from_hotel} of the hotel. Latest M${ctx.pulse.latest.mag.toFixed(1)}.`
      );
    }
    if (ctx.mainshock) {
      lines.push(
        `Largest so far M${ctx.mainshock.mag.toFixed(1)}, ${ctx.mainshock.dist_hotel_mi} mi from the hotel. ${ctx.pulse?.felt || 0} felt reports. Tsunami clear.`
      );
    }
    if (marine) lines.push(marine);
    for (const alert of ctx.alerts || []) {
      if (/surf|beach|wind|flood/i.test(`${alert.event} ${alert.headline}`)) {
        lines.push(alert.headline || alert.event);
      }
    }
    if (sun) lines.push(`Sunrise ${sun.rise}. The sun sets over the water at ${sun.set}.`);
  } else if (day.phase === 'embarkation') {
    lines.push(`Norwegian Encore at the World Cruise Center. ${day.port_time}.`);
    lines.push('Sail-away looks across the main channel toward the Vincent Thomas Bridge.');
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
    const close = shipCloseLine(ctx.ais);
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
  if (live?.weather) {
    const wx = live.weather;
    const sky = SKY[wx.weather_code] || 'coastal sky';
    lines.push(
      `Right now ${wx.temperature_2m?.toFixed(0) ?? '—'}°F, feels ${wx.apparent_temperature?.toFixed(0) ?? '—'}°F, ${sky}. Wind ${wx.wind_speed_10m?.toFixed(0) ?? '—'} mph from the ${compass(wx.wind_direction_10m) || '—'}, gusts ${wx.wind_gusts_10m?.toFixed(0) ?? '—'}.`
    );
  }
  if (live?.marine) {
    const sea = live.marine;
    lines.push(
      `Waves about ${sea.wave_height?.toFixed(0) ?? '—'} ft. Water ${sea.sea_surface_temp_f ?? '—'}°F.`
    );
  }
  if (day?.phase === 'pre-cruise' && senses?.air) {
    lines.push(`Air quality is ${String(senses.air.category || '').toLowerCase()}${senses.air.us_aqi != null ? ` (${senses.air.us_aqi})` : ''}.`);
  }
  const beach = senses?.tide?.beach;
  if (day?.phase === 'pre-cruise' && beach?.next_high) {
    const high = `Next high tide ${beach.next_high.ft} ft at ${clockFromLocal(beach.next_high.time)}`;
    const low = beach.next_low ? `, next low ${beach.next_low.ft} ft at ${clockFromLocal(beach.next_low.time)}` : '';
    lines.push(`${high}${low}. Santa Monica Pier.`);
  }
  const harbor = senses?.tide?.harbor;
  if (day?.phase === 'embarkation' && harbor) {
    const parts = [];
    if (harbor.at_0700) parts.push(`7:00 AM water level ${harbor.at_0700.ft} ft`);
    if (harbor.at_1600) parts.push(`4:00 PM ${harbor.at_1600.ft} ft`);
    if (parts.length) lines.push(`${parts.join(', ')}. Los Angeles Outer Harbor.`);
  }
  if (forecast) {
    const high = forecast.temp_max_f != null ? Math.round(forecast.temp_max_f) : '—';
    const low = forecast.temp_min_f != null ? Math.round(forecast.temp_min_f) : '—';
    const wind = forecast.wind_max_mph != null ? Math.round(forecast.wind_max_mph) : '—';
    const gust = forecast.gust_max_mph != null ? Math.round(forecast.gust_max_mph) : '—';
    const waves = forecast.wave_max_ft != null ? forecast.wave_max_ft.toFixed(1) : '—';
    const rain = forecast.precip_prob != null ? forecast.precip_prob : '—';
    lines.push(
      `Expected ${low}–${high}°F, wind to ${wind} mph, gusts ${gust}, waves to ${waves} ft. Rain ${rain}%. ${seaLine(forecast.sea_rating)}`
    );
  }
  return lines;
}

function Nearby({ day }) {
  const pack = nearbyFor(day?.date);
  if (!pack) return null;
  return (
    <article className="bubble-day nearby">
      <div className="card-title">{pack.kicker}</div>
      <p className="nearby-note">{pack.note}</p>
      {pack.items.length > 0 && (
        <ul className="nearby-list">
          {pack.items.map((item) => (
            <li key={item.title}>
              <div className="k">{item.tag}</div>
              <div className="nearby-title">{item.title}</div>
              <p>{item.detail}</p>
              {item.href && (
                <a href={item.href} target="_blank" rel="noreferrer">
                  {item.link || 'Details'}
                </a>
              )}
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
    <article className={`bubble-day${kicker === 'Tomorrow' ? ' next' : ''}`}>
      <div className="card-title">
        <MapPin size={14} /> {kicker} · {niceDay(day.date)}
      </div>
      <h2>{day.location}</h2>
      <p className="bubble-when">{day.port_time}</p>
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
      <button type="button" className="btn" onClick={onShow}>
        Show on the map
      </button>
    </article>
  );
}

export default function BubbleBoard({ data, pulse, onShow }) {
  const days = data.trip?.itinerary || [];
  const active = data.trip?.active_day;
  const idx = days.findIndex((d) => d.date === active?.date);
  const today = (idx >= 0 ? days[idx] : active) || null;
  const tomorrow = idx >= 0 ? days[idx + 1] : null;
  const forecast = (date) => (data.predictive_path || []).find((leg) => leg.date === date);
  const ctx = {
    pulse,
    alerts: data.alerts,
    mainshock: data.earthquakes?.geometry?.mainshock,
    daily: data.family_conditions?.daily,
    senses: data.senses,
    ais: data.ship?.ais,
  };

  return (
    <section className="bubble-board" aria-label="Heather and Dan bubble">
      <div className="bubble-lead">
        <div className="card-title">Heather &amp; Dan</div>
        <p>Places they can reach are on the left. The day stays on the right.</p>
      </div>
      <div className="bubble-split">
        <Nearby day={today} />
        <div className="bubble-grid">
        <BubbleDay
          kicker="Today"
          day={today}
          sights={sightsFor(today, ctx)}
          conditions={conditionsFor(today, forecast(today?.date), data.family_conditions, data.senses)}
          onShow={() => onShow(today)}
        />
        <BubbleDay
          kicker="Tomorrow"
          day={tomorrow}
          sights={sightsFor(tomorrow, ctx)}
          conditions={conditionsFor(tomorrow, forecast(tomorrow?.date), null, data.senses)}
          onShow={() => onShow(tomorrow)}
        />
        </div>
      </div>
    </section>
  );
}
