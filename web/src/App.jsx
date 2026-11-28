import React, { useEffect, useState, useCallback } from 'react';
import {
  Activity,
  AlertTriangle,
  Anchor,
  Camera,
  Compass,
  ExternalLink,
  MapPin,
  Newspaper,
  Radio,
  RefreshCw,
  Ship,
  Thermometer,
  Waves,
  Wind,
} from 'lucide-react';
import TacticalMap from './components/TacticalMap.jsx';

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

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(new Date());
  const [wxTarget, setWxTarget] = useState('family'); // 'family' | 'ship'
  const [quakeSort, setQuakeSort] = useState('strongest'); // 'strongest' | 'nearest'
  const [layers, setLayers] = useState({ route: true, quakes: true, buoys: true });
  const [focusTarget, setFocusTarget] = useState(null);
  const [activeCamId, setActiveCamId] = useState('encore-bow');
  const [liveNote, setLiveNote] = useState('Collector snapshot loaded');

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await fetch(`./data/voyage-data.json?t=${Date.now()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData(json);
      setError(null);
      return json;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  // Client-side live refresh of CORS-enabled public APIs (Open-Meteo, USGS, NWS)
  const refreshLiveFeeds = async () => {
    if (!data) return;
    setRefreshing(true);
    try {
      const base = (await loadSnapshot()) || data;
      const lat = base.trip.family_coords.lat;
      const lon = base.trip.family_coords.lon;

      const [wxRes, marRes, qRes, alRes] = await Promise.allSettled([
        fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America/Los_Angeles`
        ).then((r) => r.json()),
        fetch(
          `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon - 0.08}&current=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature&length_unit=imperial&timezone=America/Los_Angeles`
        ).then((r) => r.json()),
        fetch(
          `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=2026-11-27T00:00:00&minlatitude=18.0&maxlatitude=36.0&minlongitude=-121.0&maxlongitude=-103.0&minmagnitude=1.8&orderby=time&limit=150`
        ).then((r) => r.json()),
        fetch(`https://api.weather.gov/alerts/active?point=33.8553,-118.3907`).then((r) => r.json()),
      ]);

      const next = structuredClone(base);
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
        const parsed = qRes.value.features.map((f) => {
          const p = f.properties || {};
          const [qlon, qlat, depth] = f.geometry.coordinates;
          const R = 6371;
          const dLat = ((qlat - lat) * Math.PI) / 180;
          const dLon = ((qlon - lon) * Math.PI) / 180;
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos((lat * Math.PI) / 180) * Math.cos((qlat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
          const dist = Number((2 * R * Math.asin(Math.sqrt(a))).toFixed(1));
          return {
            id: f.id,
            mag: Number((p.mag || 0).toFixed(2)),
            place: p.place || 'Unknown',
            time_ms: p.time,
            time_iso: new Date(p.time).toISOString().replace('.000Z', 'Z'),
            lat: Number(qlat.toFixed(4)),
            lon: Number(qlon.toFixed(4)),
            depth_km: Number((depth || 0).toFixed(1)),
            tsunami: p.tsunami || 0,
            url: p.url,
            dist_family_km: dist,
          };
        });
        next.earthquakes.all = parsed;
        next.earthquakes.total_corridor = parsed.length;
        next.earthquakes.strongest = [...parsed].sort((a, b) => b.mag - a.mag).slice(0, 15);
        next.earthquakes.nearest = [...parsed].sort((a, b) => a.dist_family_km - b.dist_family_km).slice(0, 15);
        next.earthquakes.max_mag = next.earthquakes.strongest[0]?.mag ?? 0;
      }
      if (alRes.status === 'fulfilled' && alRes.value?.features) {
        next.alerts = alRes.value.features.map((f) => ({
          id: f.properties?.id,
          event: f.properties?.event,
          severity: f.properties?.severity,
          headline: f.properties?.headline,
          sender: f.properties?.senderName,
        }));
      }

      setData(next);
      setLiveNote(`Live browser sync at ${fmtClock(new Date(), 'America/Chicago')} CST`);
    } finally {
      setRefreshing(false);
    }
  };

  if (error) {
    return (
      <div className="app-shell">
        <div className="card">
          <div className="card-title">Telemetry Offline</div>
          <p>Could not load voyage telemetry ({error}). Run collector/collect.py first.</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="app-shell">
        <div className="card">
          <div className="card-title">Acquiring Satellite &amp; AIS Telemetry...</div>
        </div>
      </div>
    );
  }

  const activeDay = data.trip.active_day;
  const ais = data.ship.ais || {};
  const wxObj = wxTarget === 'family' ? data.family_conditions?.weather : data.ship?.weather;
  const marObj = wxTarget === 'family' ? data.family_conditions?.marine : data.ship?.marine;
  const quakeList = quakeSort === 'strongest' ? data.earthquakes.strongest : data.earthquakes.nearest;

  return (
    <div className="app-shell">
      {/* Active Weather / Marine Alerts */}
      {data.alerts?.length > 0 && (
        <div className="alert-banner">
          <span className="alert-pill">
            <AlertTriangle size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            ACTIVE NWS ALERT
          </span>
          {data.alerts.map((al, i) => (
            <span key={al.id || i}>
              <strong>{al.event}:</strong> {al.headline}
            </span>
          ))}
        </div>
      )}

      {/* Command Header */}
      <header className="cmd-header">
        <div className="brand-block">
          <div className="brand-kicker">CRUISE.DLXSTUDIOS.AI // 10-DAY VOYAGE TELEMETRY</div>
          <h1>
            <span className="status-dot" />
            Norwegian Encore · Mexican Riviera Mission
          </h1>
          <div className="brand-sub">
            <strong>Now:</strong> {activeDay.title} — {activeDay.location} ({activeDay.port_time})
          </div>
        </div>

        <div className="header-right">
          <div className="clock-box">
            <span className="lbl">SHIP / PST</span>
            <span className="val">{fmtClock(now, 'America/Los_Angeles')}</span>
          </div>
          <div className="clock-box">
            <span className="lbl">HOME / WI (CST)</span>
            <span className="val">{fmtClock(now, 'America/Chicago')}</span>
          </div>
          <div className="clock-box">
            <span className="lbl">UTC ZULU</span>
            <span className="val">{fmtClock(now, 'UTC')}</span>
          </div>
          <div className="day-badge">
            DAY {activeDay.day} / {data.trip.total_days}
          </div>
          <button className="btn" onClick={refreshLiveFeeds} disabled={refreshing}>
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'SYNCING...' : 'LIVE SYNC'}
          </button>
        </div>
      </header>

      {/* Hero Grid: Tactical Map + Bridge Cam / Ship Vitals */}
      <section className="hero-grid">
        <div className="card">
          <div className="card-head">
            <div className="card-title">
              <Compass size={15} /> Tactical Maritime &amp; Seismic Map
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
                NOAA Buoys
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
          <TacticalMap data={data} layers={layers} focusTarget={focusTarget} />
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-title">
              <Camera size={15} /> Live Bridge Bow Cam &amp; AIS
            </div>
            <span className="card-meta">IMO {data.ship.imo} · MMSI {data.ship.mmsi}</span>
          </div>

          <div className="cam-frame">
            <img
              src={`./cam/latest.jpg?t=${data.generated_at}`}
              alt="Norwegian Encore Forward Bridge Webcam"
            />
            <div className="cam-overlay">
              <span className="live-tag">
                <Radio size={12} /> BOW CAM SNAPSHOT
              </span>
              <span>{data.ship.cam_frame_count} frames archived</span>
            </div>
          </div>

          <div className="vitals-grid">
            <div className="vital-cell">
              <div className="k">Live AIS Position</div>
              <div className="v">
                {ais.lat != null ? `${ais.lat.toFixed(3)}°N, ${Math.abs(ais.lon).toFixed(3)}°W` : '—'}
              </div>
            </div>
            <div className="vital-cell">
              <div className="k">Speed / Heading</div>
              <div className="v">
                {ais.sog ?? '—'} kn · {ais.heading ?? ais.cog ?? '—'}° ({degToCompass(ais.heading ?? ais.cog)})
              </div>
            </div>
            <div className="vital-cell">
              <div className="k">Destination / ETA</div>
              <div className="v">
                {ais.destination || 'US LAX'} · {ais.eta || 'Nov 29 AM'}
              </div>
            </div>
            <div className="vital-cell">
              <div className="k">Ship ↔ Family Dist</div>
              <div className="v">
                {data.trip.ship_to_family_km} km ({Math.round(data.trip.ship_to_family_km * 0.53996)} nm)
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

      {/* Telemetry Target Switch + 6-KPI Strip */}
      <div className="card-head" style={{ marginBottom: 10 }}>
        <div className="card-title">
          <Waves size={15} /> Live Atmospheric &amp; Sea State Telemetry
        </div>
        <div className="map-controls">
          <button
            className={`mini-btn ${wxTarget === 'family' ? 'on' : ''}`}
            onClick={() => setWxTarget('family')}
          >
            <MapPin size={11} style={{ verticalAlign: '-1px', marginRight: 4 }} />
            Family Location ({activeDay.day <= 2 ? 'Hermosa Beach' : 'Onboard'})
          </button>
          <button
            className={`mini-btn ${wxTarget === 'ship' ? 'on' : ''}`}
            onClick={() => setWxTarget('ship')}
          >
            <Ship size={11} style={{ verticalAlign: '-1px', marginRight: 4 }} />
            Ship Live Position (Off Baja)
          </button>
        </div>
      </div>

      <section className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label"><Thermometer size={12} /> Air Temp</div>
          <div className="kpi-val">{wxObj?.temperature_2m != null ? `${wxObj.temperature_2m.toFixed(1)}°F` : '—'}</div>
          <div className="kpi-sub">
            Feels {wxObj?.apparent_temperature?.toFixed(1) ?? '—'}°F · {WMO_MAP[wxObj?.weather_code] || 'Coastal'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label"><Waves size={12} /> Wave Height</div>
          <div className="kpi-val">{marObj?.wave_height != null ? `${marObj.wave_height.toFixed(1)} ft` : '—'}</div>
          <div className="kpi-sub">
            Swell {marObj?.swell_wave_height?.toFixed(1) ?? '—'} ft @ {marObj?.swell_wave_period?.toFixed(1) ?? '—'}s
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label"><Compass size={12} /> Swell Dir / SST</div>
          <div className="kpi-val">{marObj?.sea_surface_temp_f != null ? `${marObj.sea_surface_temp_f}°F` : '—'}</div>
          <div className="kpi-sub">
            Water {marObj?.sea_surface_temp_c ?? '—'}°C · From {degToCompass(marObj?.wave_direction)} ({marObj?.wave_direction ?? '—'}°)
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label"><Wind size={12} /> Wind &amp; Gusts</div>
          <div className="kpi-val">{wxObj?.wind_speed_10m != null ? `${wxObj.wind_speed_10m.toFixed(1)} mph` : '—'}</div>
          <div className="kpi-sub">
            Gusts {wxObj?.wind_gusts_10m?.toFixed(1) ?? '—'} mph · {degToCompass(wxObj?.wind_direction_10m)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label"><Activity size={12} /> Barometer / RH</div>
          <div className="kpi-val">{wxObj?.surface_pressure != null ? `${wxObj.surface_pressure.toFixed(1)}` : '—'}</div>
          <div className="kpi-sub">hPa · Humidity {wxObj?.relative_humidity_2m ?? '—'}%</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label"><AlertTriangle size={12} /> Seismic Max</div>
          <div className="kpi-val" style={{ color: data.earthquakes.max_mag >= 4 ? '#f87171' : '#38bdf8' }}>
            M {data.earthquakes.max_mag.toFixed(2)}
          </div>
          <div className="kpi-sub">{data.earthquakes.total_corridor} corridor quakes since Nov 27</div>
        </div>
      </section>

      {/* Split Deck: USGS Seismic Watch & Happening Now */}
      <section className="split-grid">
        <div className="card">
          <div className="card-head">
            <div className="card-title">
              <Activity size={15} /> USGS Seismic Radar (Pacific Corridor)
            </div>
            <div className="map-controls">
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
                Closest to Family
              </button>
            </div>
          </div>

          <div className="scroll-list">
            {quakeList.map((q) => {
              const cls = q.mag >= 4.0 ? 'mag-high' : q.mag >= 3.0 ? 'mag-med' : 'mag-low';
              return (
                <div className="quake-row" key={q.id}>
                  <div className={`mag-badge ${cls}`}>M{q.mag.toFixed(1)}</div>
                  <div>
                    <div className="quake-place">
                      {q.place}
                      {q.felt ? <span className="ext-pill" style={{ marginLeft: 8 }}>{q.felt} felt (DYFI)</span> : null}
                      {q.mmi ? <span className="ext-pill" style={{ marginLeft: 6 }}>MMI {Number(q.mmi).toFixed(1)}</span> : null}
                      {q.shakealert ? <span className="alert-pill" style={{ marginLeft: 6 }}>SHAKEALERT</span> : null}
                    </div>
                    <div className="quake-meta">
                      {q.dist_family_km} km from family · Depth {q.depth_km} km · {q.time_iso.replace('T', ' ').replace('Z', ' UTC')}
                    </div>
                  </div>
                  {q.url && (
                    <a className="ext-pill" href={q.url} target="_blank" rel="noreferrer">
                      USGS ↗
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-title">
              <Newspaper size={15} /> Happening Now — Local Intel
            </div>
            <span className="card-meta">{activeDay.location}</span>
          </div>

          <div className="scroll-list">
            {(data.happening_now || []).map((item, idx) => (
              <div className="news-row" key={idx}>
                <a className="news-title" href={item.link || '#'} target="_blank" rel="noreferrer">
                  {item.title}
                </a>
                <div className="news-meta">
                  {item.source || 'Local Wire'} {item.published ? `· ${item.published}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Ship & Port Cams Matrix */}
      {data.cameras?.length > 0 && (() => {
        const currentCam = data.cameras.find((c) => c.id === activeCamId) || data.cameras[0];
        return (
          <section className="card" style={{ marginBottom: 16 }}>
            <div className="card-head">
              <div className="card-title">
                <Camera size={15} /> Live Ship &amp; Port Camera Wall (6 Feeds)
              </div>
              <div className="map-controls">
                {data.cameras.map((cam) => (
                  <button
                    key={cam.id}
                    className={`mini-btn ${currentCam.id === cam.id ? 'on' : ''}`}
                    onClick={() => setActiveCamId(cam.id)}
                  >
                    {cam.name.split('·')[0].trim()}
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
                {currentCam.type === 'youtube' && (
                  <iframe
                    src={`https://www.youtube.com/embed/${currentCam.youtube_id}?autoplay=0&mute=1&rel=0`}
                    title={currentCam.name}
                    style={{ width: '100%', height: '100%', border: 0 }}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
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
                        Open Official Live Stream <ExternalLink size={12} />
                      </a>
                      {currentCam.alt_url && (
                        <a className="btn" href={currentCam.alt_url} target="_blank" rel="noreferrer">
                          Backup Feed <ExternalLink size={12} />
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
                    <div className="link-row" style={{ marginTop: 6 }}>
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
      {data.concerns?.length > 0 && (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <div className="card-title">
              <AlertTriangle size={15} /> Unusual Activity &amp; Hazard Watch (Auto-Triaged)
            </div>
            <span className="card-meta">USGS DYFI/ShakeAlert · NWS · NHC · PTWC · Sea State</span>
          </div>
          <div className="split-grid" style={{ marginBottom: 0 }}>
            {data.concerns.map((c, idx) => (
              <div
                key={idx}
                className="news-row"
                style={{
                  borderColor:
                    c.level === 'HIGH'
                      ? 'rgba(239,68,68,0.6)'
                      : c.level === 'ELEVATED'
                      ? 'rgba(245,158,11,0.55)'
                      : 'rgba(16,185,129,0.45)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>{c.title}</strong>
                  <span
                    className="alert-pill"
                    style={{
                      background:
                        c.level === 'HIGH' ? '#ef4444' : c.level === 'ELEVATED' ? '#f59e0b' : '#10b981',
                      color: '#040811',
                    }}
                  >
                    {c.level} · {c.category}
                  </span>
                </div>
                <div className="news-meta" style={{ marginTop: 6 }}>{c.detail}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Predictive Cruise Path & Storm Outlook */}
      {data.predictive_path?.length > 0 && (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <div className="card-title">
              <Wind size={15} /> Predictive Cruise Path &amp; Storm Corridor (Day-by-Day At-Ship Forecast)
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
                  <th>Sea Rating</th>
                </tr>
              </thead>
              <tbody>
                {data.predictive_path.map((leg) => (
                  <tr key={leg.day}>
                    <td><strong>Day {leg.day}</strong> ({leg.date.slice(5)})</td>
                    <td>{leg.title}</td>
                    <td>
                      {leg.temp_max_f != null ? `${Math.round(leg.temp_max_f)}° / ${Math.round(leg.temp_min_f)}°F` : '—'}
                    </td>
                    <td>
                      {leg.wave_max_ft != null ? `${leg.wave_max_ft.toFixed(1)} ft (${leg.wave_period_max_s?.toFixed(0) ?? '—'}s)` : '—'}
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
                        {leg.sea_rating}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Undersea DART Sensors & Coastal Water-Level Gauges */}
      {data.undersea && (
        <section className="split-grid">
          <div className="card">
            <div className="card-head">
              <div className="card-title">
                <Radio size={15} /> NOAA DART Undersea Tsunami Sensors
              </div>
              <span className="card-meta">Deep-Ocean Bottom Pressure Recorders</span>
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

          <div className="card">
            <div className="card-head">
              <div className="card-title">
                <Waves size={15} /> NOAA CO-OPS Tide &amp; Tsunami Center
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
        </section>
      )}

      {/* NOAA Coastal Buoys Array */}
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div className="card-title">
            <Anchor size={15} /> NOAA NDBC Live Ocean Buoy Array (SoCal Coast)
          </div>
          <span className="card-meta">Direct Hardware Telemetry</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="buoy-table">
            <thead>
              <tr>
                <th>Station</th>
                <th>Location</th>
                <th>Wave Height</th>
                <th>Dominant Period</th>
                <th>Wave Dir</th>
                <th>Water Temp</th>
                <th>Observed (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {(data.buoys || []).map((b) => (
                <tr key={b.id}>
                  <td><strong>#{b.id}</strong></td>
                  <td>{b.name}</td>
                  <td>{b.wave_ft != null ? `${b.wave_ft} ft (${b.wave_m}m)` : '—'}</td>
                  <td>{b.dominant_period_s != null ? `${b.dominant_period_s} s` : '—'}</td>
                  <td>{b.mean_wave_dir != null ? `${b.mean_wave_dir}° (${degToCompass(b.mean_wave_dir)})` : '—'}</td>
                  <td>{b.water_temp_f != null ? `${b.water_temp_f}°F (${b.water_temp_c}°C)` : '—'}</td>
                  <td>{b.observed_utc || b.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* All 5 Key Stops Weather & Sea Strip */}
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div className="card-title">
            <MapPin size={15} /> Route Port Conditions (Live Snapshot)
          </div>
          <span className="card-meta">Hermosa Beach → LA → Cabo → Mazatlán → Puerto Vallarta</span>
        </div>
        <div className="port-grid">
          {(data.ports || []).map((pt) => (
            <div className="port-card" key={pt.id}>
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
                SST {pt.marine?.sea_surface_temp_f ?? '—'}°F · Wind {pt.weather?.wind_speed_10m?.toFixed(0) ?? '—'} mph
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 10-Day Voyage Mission Timeline */}
      <section className="card">
        <div className="card-head">
          <div className="card-title">
            <Ship size={15} /> 10-Day Voyage Mission Log (Nov 27 – Dec 6, 2026)
          </div>
          <span className="card-meta">
            {data.history?.snapshots?.length || 1} telemetry snapshots · {data.history?.ais_track?.length || 1} AIS fixes archived
          </span>
        </div>
        <div className="timeline-grid">
          {(data.trip.itinerary || []).map((d) => {
            const isActive = d.day === activeDay.day;
            const isPast = d.day < activeDay.day;
            return (
              <div key={d.day} className={`day-card ${isActive ? 'active' : isPast ? 'past' : ''}`}>
                <div className="day-num">
                  <span>DAY {d.day} · {d.date.slice(5)}</span>
                  <span>{isActive ? '● LIVE' : isPast ? 'DONE' : d.phase.toUpperCase()}</span>
                </div>
                <div className="day-title">{d.title}</div>
                <div className="day-sub">{d.port_time}</div>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="footer-note">
        DLX Studios (Dunker + Lux) · Target Host: <strong>cruise.dlxstudios.ai</strong> · Last Collector Run:{' '}
        {data.generated_at} · {liveNote}
      </footer>
    </div>
  );
}
