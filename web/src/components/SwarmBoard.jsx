import { Activity, ExternalLink } from 'lucide-react';
import { ageLabel } from '../quake.js';

function magClass(mag) {
  if (mag >= 4) return 'mag-high';
  if (mag >= 3) return 'mag-med';
  return 'mag-low';
}

export default function SwarmBoard({ pulse, now, liveNote, compact, onSelect, selectedId }) {
  const latest = pulse.latest;
  const nowMs = now.getTime();
  const peak = Math.max(1, ...pulse.hours.map((h) => h.count));

  if (compact) {
    return (
      <section className="swarm-board compact" aria-label="Offshore quakes">
        <span className={`swarm-status${pulse.active ? ' on' : ''}`}>
          {pulse.active ? 'Quakes offshore' : 'Quiet offshore'}
        </span>
        {latest ? (
          <button
            type="button"
            className="swarm-compact-btn"
            onClick={() => onSelect?.(latest)}
            title="Show latest quake on the map"
          >
            <strong>M{latest.mag.toFixed(2)}</strong> {latest.place} · {ageLabel(latest.time_ms, nowMs)} ·{' '}
            {pulse.h1.length} in the last hour · {pulse.h6.length} in 6 hours
          </button>
        ) : (
          <span className="swarm-compact-copy">Waiting on the first hotel-area event.</span>
        )}
        <span className="card-meta">{liveNote}</span>
      </section>
    );
  }

  return (
    <section className="swarm-board" aria-label="Offshore quakes">
      <div className="swarm-lead">
        <div className="card-title">
          <Activity size={15} /> Quakes offshore
        </div>
        <div className="swarm-status">
          {pulse.active ? `${pulse.h1.length} in the last hour` : 'Quiet offshore'}
        </div>
        {latest ? (
          <>
            <button type="button" className="swarm-latest" onClick={() => onSelect(latest)}>
              <span className={`mag-badge ${magClass(latest.mag)}`}>M{latest.mag.toFixed(2)}</span>
              <span>
                <span className="quake-place">{latest.place}</span>
                <span className="quake-meta">
                  {ageLabel(latest.time_ms, nowMs)} · {latest.dist_hotel_mi} mi {latest.bearing_from_hotel} of the hotel · depth {latest.depth_km} km
                </span>
              </span>
            </button>
            <div className="link-row">
              {latest.url && (
                <a className="ext-pill" href={latest.url} target="_blank" rel="noreferrer">
                  Latest USGS event <ExternalLink size={10} />
                </a>
              )}
              <a
                className="ext-pill"
                href="https://earthquake.usgs.gov/earthquakes/map/?extent=33.55,-118.75&extent=34.1,-118.05"
                target="_blank"
                rel="noreferrer"
              >
                USGS South Bay map <ExternalLink size={10} />
              </a>
            </div>
          </>
        ) : (
          <p className="quake-meta">Hotel-area events will land here as USGS publishes them.</p>
        )}
        <div className="card-meta">{liveNote}</div>
      </div>

      <div className="swarm-stats">
        <div className="vital-cell">
          <div className="k">Last hour</div>
          <div className="v">{pulse.h1.length}</div>
          <div className="kpi-sub">within 30 km</div>
        </div>
        <div className="vital-cell">
          <div className="k">Last 6 hours</div>
          <div className="v">{pulse.h6.length}</div>
          <div className="kpi-sub">within 30 km</div>
        </div>
        <div className="vital-cell">
          <div className="k">Last 24 hours</div>
          <div className="v">{pulse.h24.length}</div>
          <div className="kpi-sub">{pulse.localCount} since Nov 27</div>
        </div>
        <div className="vital-cell">
          <div className="k">M3.0+ / felt</div>
          <div className="v">{pulse.m3}</div>
          <div className="kpi-sub">{pulse.felt} DYFI reports · {pulse.tsunami ? 'Tsunami flag' : 'Tsunami clear'}</div>
        </div>
      </div>

      <div className="swarm-side">
        <div className="k">Events per hour · 24h · 30 km</div>
        <div className="hour-bars" aria-hidden="true">
          {pulse.hours.map((h, i) => (
            <span
              key={i}
              title={`${h.count} event${h.count === 1 ? '' : 's'}${h.max ? ` · max M${h.max.toFixed(1)}` : ''}`}
              style={{ height: `${Math.max(4, (h.count / peak) * 100)}%`, opacity: h.count ? 1 : 0.25 }}
            />
          ))}
        </div>
        <div className="swarm-recent">
          {pulse.recent.map((q) => (
            <button
              type="button"
              key={q.id}
              className={`swarm-chip ${selectedId === q.id ? 'on' : ''}`}
              onClick={() => onSelect(q)}
            >
              <b>M{q.mag.toFixed(1)}</b>
              <span>{ageLabel(q.time_ms, nowMs)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
