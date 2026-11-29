import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, Trash2, X } from 'lucide-react';
import { clockLabel, readPhotoMeta } from '../photoMeta.js';

const DB_NAME = 'dlx-trip-pics';
const STORE = 'pics';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function withStore(mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const done = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(done);
        tx.onerror = () => reject(tx.error);
      }),
  );
}

function listPics() {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      }),
  );
}

function putPic(rec) {
  return withStore('readwrite', (store) => store.put(rec));
}

function deletePic(id) {
  return withStore('readwrite', (store) => store.delete(id));
}

function byTaken(a, b) {
  return (a.taken || '').localeCompare(b.taken || '');
}

function attachUrl(rec) {
  if (!rec?.blob) return { ...rec, url: '' };
  return { ...rec, url: URL.createObjectURL(rec.blob) };
}

export function useTripPics() {
  const [pics, setPics] = useState([]);
  const [note, setNote] = useState('');
  const [activePicId, setActivePicId] = useState(null);
  const inputRef = useRef(null);
  const urlsRef = useRef(new Set());

  const trackWithUrl = useCallback((rec) => {
    const withUrl = attachUrl(rec);
    if (withUrl.url) urlsRef.current.add(withUrl.url);
    return withUrl;
  }, []);

  useEffect(() => {
    let stop = false;
    listPics()
      .then((rows) => {
        if (stop) return;
        const hydrated = rows.sort(byTaken).map(trackWithUrl);
        setPics(hydrated);
      })
      .catch(() => {
        if (!stop) setNote('This browser could not keep the photos.');
      });
    return () => {
      stop = true;
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current.clear();
    };
  }, [trackWithUrl]);

  async function onFiles(event) {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    if (!files.length) return;
    const added = [];
    for (const file of files) {
      try {
        const meta = await readPhotoMeta(file);
        const rec = {
          id: crypto.randomUUID(),
          name: file.name,
          type: file.type || 'application/octet-stream',
          blob: file,
          taken: meta.taken,
          offset: meta.offset,
          dateKey: meta.taken ? meta.taken.slice(0, 10) : '',
          lat: meta.lat,
          lon: meta.lon,
          timeSource: meta.timeSource,
        };
        await putPic(rec);
        added.push(trackWithUrl(rec));
      } catch {
        setNote(`${file.name} could not be read.`);
      }
    }
    if (added.length) {
      setPics((prev) => [...prev, ...added].sort(byTaken));
      const camera = added.filter((p) => p.timeSource === 'camera').length;
      const gps = added.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).length;
      const gpsBit = gps > 0 ? ` ${gps} pinned on the map.` : '';
      setNote(
        camera === added.length
          ? `${added.length} added from camera time.${gpsBit}`
          : `${added.length} added (${added.length - camera} placed by phone clock).${gpsBit}`,
      );
    }
  }

  async function removePic(id) {
    await deletePic(id);
    setPics((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      const removed = idx >= 0 ? prev[idx] : null;
      if (removed?.url) {
        URL.revokeObjectURL(removed.url);
        urlsRef.current.delete(removed.url);
      }
      const next = prev.filter((p) => p.id !== id);
      setActivePicId((cur) => {
        if (cur !== id) return cur;
        if (!next.length) return null;
        return next[Math.min(idx, next.length - 1)]?.id || null;
      });
      return next;
    });
  }

  const gpsPics = useMemo(
    () => pics.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)),
    [pics],
  );

  const openPic = useCallback((id) => setActivePicId(id), []);
  const closePic = useCallback(() => setActivePicId(null), []);
  const stepPic = useCallback(
    (delta) => {
      setActivePicId((cur) => {
        if (!cur || pics.length <= 1) return cur;
        const idx = pics.findIndex((p) => p.id === cur);
        if (idx < 0) return cur;
        const nextIdx = (idx + delta + pics.length) % pics.length;
        return pics[nextIdx].id;
      });
    },
    [pics],
  );

  return {
    pics,
    gpsPics,
    note,
    inputRef,
    activePicId,
    openPic,
    closePic,
    stepPic,
    openPicker: () => inputRef.current?.click(),
    onFiles,
    removePic,
  };
}

export function DayPics({ pics, onRemove, onOpen, onFocusMap }) {
  if (!pics?.length) return null;
  return (
    <div className="day-pics">
      {pics.map((pic) => {
        const hasGps = Number.isFinite(pic.lat) && Number.isFinite(pic.lon);
        return (
          <figure className="day-pic" key={pic.id}>
            {pic.url ? (
              <button
                type="button"
                className="day-pic-btn"
                onClick={() => onOpen?.(pic.id)}
                title="View full photo"
              >
                <img src={pic.url} alt={pic.name || 'Trip photo'} />
              </button>
            ) : null}
            <button
              type="button"
              className="pic-x"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(pic.id);
              }}
              aria-label={`Remove ${pic.name}`}
            >
              ×
            </button>
            <figcaption>
              <time>{clockLabel(pic.taken)}</time>
              {pic.timeSource === 'phone' ? <span>phone clock</span> : null}
              {hasGps ? (
                <button
                  type="button"
                  className="pic-pin-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFocusMap?.(pic);
                  }}
                  title="Show this photo on the map"
                >
                  <MapPin size={9} /> Map
                </button>
              ) : null}
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

export function PicLightbox({ pics, activePicId, itinerary, onClose, onStep, onRemove, onFocusMap }) {
  const idx = pics.findIndex((p) => p.id === activePicId);
  const pic = idx >= 0 ? pics[idx] : null;

  useEffect(() => {
    if (!pic) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onStep(-1);
      else if (e.key === 'ArrowRight') onStep(1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pic, onClose, onStep]);

  if (!pic) return null;

  const matchedDay = (itinerary || []).find((d) => d.date === pic.dateKey);
  const dayLabel = matchedDay
    ? `Day ${matchedDay.day} (${matchedDay.date.slice(5)}) · ${matchedDay.title}`
    : pic.dateKey || 'Trip photo';
  const hasGps = Number.isFinite(pic.lat) && Number.isFinite(pic.lon);

  return (
    <div
      className="pic-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Trip photo viewer"
      onClick={onClose}
    >
      <div className="pic-lightbox-card" onClick={(e) => e.stopPropagation()}>
        <div className="pic-lightbox-head">
          <div>
            <div className="pic-lightbox-day">{dayLabel}</div>
            <div className="pic-lightbox-meta">
              {clockLabel(pic.taken)}
              {pic.timeSource === 'phone' ? ' · phone clock' : ' · camera time'}
              {hasGps
                ? ` · ${Math.abs(pic.lat).toFixed(4)}°${pic.lat >= 0 ? 'N' : 'S'}, ${Math.abs(pic.lon).toFixed(4)}°${pic.lon >= 0 ? 'E' : 'W'}`
                : ' · no GPS on file'}
              {pics.length > 1 ? ` · ${idx + 1} / ${pics.length}` : ''}
            </div>
          </div>
          <div className="pic-lightbox-actions">
            {hasGps ? (
              <button
                type="button"
                className="mini-btn on"
                onClick={() => {
                  onClose();
                  onFocusMap?.(pic);
                }}
              >
                <MapPin size={12} /> Show on Map
              </button>
            ) : null}
            <button
              type="button"
              className="mini-btn"
              onClick={() => onRemove(pic.id)}
              title="Remove from this browser"
            >
              <Trash2 size={12} /> Remove
            </button>
            <button type="button" className="mini-btn" onClick={onClose} aria-label="Close photo viewer">
              <X size={14} /> Close
            </button>
          </div>
        </div>

        <div className="pic-lightbox-stage">
          {pics.length > 1 ? (
            <button
              type="button"
              className="pic-nav prev"
              onClick={() => onStep(-1)}
              aria-label="Previous photo"
            >
              <ChevronLeft size={22} />
            </button>
          ) : null}
          <img src={pic.url} alt={pic.name || 'Trip photo'} className="pic-lightbox-img" />
          {pics.length > 1 ? (
            <button
              type="button"
              className="pic-nav next"
              onClick={() => onStep(1)}
              aria-label="Next photo"
            >
              <ChevronRight size={22} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
