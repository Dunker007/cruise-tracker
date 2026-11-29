import React from 'react';
import { Activity, BarChart3 } from 'lucide-react';

function Sparkline({ points, color = '#38bdf8', unit = '', label = '' }) {
  const valid = (points || []).filter((p) => p.v != null && Number.isFinite(p.v));
  if (valid.length === 0) {
    return (
      <div className="vital-cell">
        <div className="k">{label}</div>
        <div className="v">—</div>
        <div className="kpi-sub">Collecting history...</div>
      </div>
    );
  }
  const vals = valid.map((p) => p.v);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const W = 260;
  const H = 64;
  const pad = 6;
  const coords = valid.map((p, i) => {
    const x = valid.length === 1 ? W / 2 : pad + (i / (valid.length - 1)) * (W - pad * 2);
    const y = H - pad - ((p.v - min) / span) * (H - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const latest = valid[valid.length - 1].v;

  return (
    <div className="vital-cell" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span className="k">{label}</span>
        <span className="v" style={{ color }}>
          {latest.toFixed(1)} {unit}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 64, overflow: 'visible' }}>
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={coords.join(' ')}
        />
        {(() => {
          const bi = valid.findIndex((p) => p.board);
          if (bi <= 0) return null;
          const [bx] = coords[bi].split(',');
          return (
            <line x1={bx} x2={bx} y1={0} y2={H} stroke="#e2e8f0" strokeOpacity="0.45" strokeDasharray="3 3">
              <title>All aboard · Sun Nov 29, 3:00 PM</title>
            </line>
          );
        })()}
        {(() => {
          const [cx, cy] = coords[coords.length - 1].split(',');
          return <circle cx={cx} cy={cy} r={3.8} fill={color} />;
        })()}
      </svg>
      <div className="kpi-sub" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Low {min.toFixed(1)}{unit}</span>
        <span>{valid.length} readings</span>
        <span>High {max.toFixed(1)}{unit}</span>
      </div>
    </div>
  );
}

function QuakeDays({ dailyQuakes }) {
  if (!dailyQuakes.length) return null;
  const maxDailyCount = Math.max(1, ...dailyQuakes.map((d) => d.count));
  return (
    <div className="card">
      <div className="kpi-label" style={{ marginBottom: 8 }}>
        <Activity size={12} /> Quakes by day
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        {dailyQuakes.map((d) => {
          const pct = Math.max(14, Math.round((d.count / maxDailyCount) * 84));
          const isHigh = d.max_mag >= 4.0;
          return (
            <div
              key={d.date}
              style={{
                minWidth: 110,
                background: 'rgba(5,10,20,0.6)',
                border: '1px solid rgba(56,189,248,0.18)',
                borderRadius: 8,
                padding: '8px 10px',
                fontFamily: 'var(--mono)',
                fontSize: 11,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span>{d.date.slice(5)}</span>
                <span style={{ color: isHigh ? '#fca5a5' : '#38bdf8', fontWeight: 700 }}>
                  M{d.max_mag.toFixed(1)}
                </span>
              </div>
              <div
                style={{
                  height: 8,
                  width: `${pct}%`,
                  borderRadius: 4,
                  background: isHigh ? '#ef4444' : '#38bdf8',
                }}
              />
              <div style={{ color: 'var(--muted)', marginTop: 5 }}>{d.count} that day</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function TelemetryCharts({ data, part = 'story' }) {
  const inbound = data?.history?.inbound || {};
  const cruiseSnaps = data?.history?.snapshots || [];
  const cruiseAis = data?.history?.ais_track || [];
  // Whole trip: Encore's inbound leg (tracked since Day 1) + everything since boarding.
  const snaps = [...(inbound.snapshots || []), ...cruiseSnaps];
  const aisTrack = [...(inbound.ais_track || []), ...cruiseAis];
  const aisBoard = (inbound.ais_track || []).length;
  const snapBoard = (inbound.snapshots || []).length;
  const dailyQuakes = data?.earthquakes?.daily || [];
  const kpRecent = data?.space_weather?.recent || [];

  if (part === 'quakes') return <QuakeDays dailyQuakes={dailyQuakes} />;

  return (
    <section className="card" style={{ marginBottom: 16 }}>
      <div className="card-head">
        <div className="card-title">
          <BarChart3 size={15} /> The trip so far
        </div>
        <span className="card-meta">
          {aisTrack.length} ship positions · dashed line = boarding
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: 12,
        }}
      >
        <Sparkline
          label="Ship speed"
          unit="kn"
          color="#10b981"
          points={aisTrack.map((p, i) => ({ v: p.sog, board: i === aisBoard && aisBoard > 0 }))}
        />
        <Sparkline
          label="Wave height"
          unit="ft"
          color="#38bdf8"
          points={snaps.map((s, i) => ({ v: s.wave_ft, board: i === snapBoard && snapBoard > 0 }))}
        />
      </div>
      <details className="saved-readings">
        <summary>Saved readings</summary>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
            gap: 12,
            marginTop: 8,
          }}
        >
          <Sparkline
            label="Air pressure"
            unit="hPa"
            color="#a78bfa"
            points={snaps.map((s, i) => ({ v: s.pressure_hpa, board: i === snapBoard && snapBoard > 0 }))}
          />
          <Sparkline
            label="Geomagnetic Kp"
            unit="Kp"
            color="#f59e0b"
            points={kpRecent.map((k) => ({ v: k.kp }))}
          />
        </div>
      </details>
    </section>
  );
}
