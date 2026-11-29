import React, { useEffect, useState } from 'react';

function fmtClock(date, timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function fmtCountdown(now) {
  const milestones = [
    { label: 'All aboard · 3:00 PM', ts: Date.parse('2026-11-29T23:00:00Z') },
    { label: 'Sail-away · 4:00 PM', ts: Date.parse('2026-11-30T00:00:00Z') },
    { label: 'First sunset at sea', ts: Date.parse('2026-11-30T00:44:00Z') },
    { label: 'Cabo San Lucas', ts: Date.parse('2026-12-01T18:00:00Z') },
    { label: 'Mazatlán', ts: Date.parse('2026-12-02T15:00:00Z') },
    { label: 'Puerto Vallarta', ts: Date.parse('2026-12-03T14:00:00Z') },
    { label: 'Back in San Pedro', ts: Date.parse('2026-12-06T15:00:00Z') },
  ];
  const next = milestones.find((m) => m.ts > now.getTime());
  if (!next) return { label: 'Voyage complete', text: 'Home safe' };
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

export default function HeaderClocks({ generatedAt, liveSyncedAt, shipClock, activeDayNum, totalDays }) {
  const [tick, setTick] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setTick(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const snapMs = Date.parse(generatedAt);
  const freshMs = Math.max(Number.isFinite(snapMs) ? snapMs : 0, liveSyncedAt || 0);
  const ageMin = Math.max(0, Math.floor((tick.getTime() - freshMs) / 60000));
  const level = ageMin >= 60 ? 'stale' : ageMin >= 30 ? 'aging' : 'fresh';
  const ageText =
    ageMin < 1
      ? 'just now'
      : ageMin < 60
        ? `${ageMin} min ago`
        : `${Math.floor(ageMin / 60)}h ${ageMin % 60}m ago`;
  const viaLive = Boolean(liveSyncedAt && liveSyncedAt > snapMs);
  const cd = fmtCountdown(tick);

  return (
    <div className="header-clocks">
      <div
        className={`fresh-pill ${level}`}
        role="status"
        title={
          viaLive
            ? 'Pulled live by this browser from the ship tracker and weather services'
            : `Collector snapshot ${generatedAt}`
        }
      >
        <span className="fresh-dot" />
        <span className="lbl">{viaLive ? 'Live in browser' : 'Updated'}</span>
        <span className="val">{ageText}</span>
      </div>
      <div className="clock-box countdown-box">
        <span className="lbl">Until · {cd.label}</span>
        <span className="val">{cd.text}</span>
      </div>
      <div className="clock-box">
        <span className="lbl">Ship · {shipClock.tag}</span>
        <span className="val">{fmtClock(tick, shipClock.tz)}</span>
      </div>
      <div className="clock-box clock-home">
        <span className="lbl">Home · WI</span>
        <span className="val">{fmtClock(tick, 'America/Chicago')}</span>
      </div>
      <div className="day-badge">
        Day {activeDayNum} / {totalDays}
      </div>
    </div>
  );
}
