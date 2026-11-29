import React, { useEffect, useRef, useState } from 'react';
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

export function useTripPics() {
  const [pics, setPics] = useState([]);
  const [note, setNote] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    let stop = false;
    listPics()
      .then((rows) => {
        if (!stop) setPics(rows.sort(byTaken));
      })
      .catch(() => {
        if (!stop) setNote('This browser could not keep the photos.');
      });
    return () => {
      stop = true;
    };
  }, []);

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
        added.push(rec);
      } catch {
        setNote(`${file.name} could not be read.`);
      }
    }
    if (added.length) {
      setPics((prev) => [...prev, ...added].sort(byTaken));
      const camera = added.filter((p) => p.timeSource === 'camera').length;
      setNote(
        camera === added.length
          ? `${added.length} added from the camera time on the file.`
          : `${added.length} added. ${added.length - camera} had no camera time, so the phone clock placed them.`,
      );
    }
  }

  async function removePic(id) {
    await deletePic(id);
    setPics((prev) => prev.filter((p) => p.id !== id));
  }

  return {
    pics,
    note,
    inputRef,
    openPicker: () => inputRef.current?.click(),
    onFiles,
    removePic,
  };
}

function PicImg({ pic }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!pic.blob) return undefined;
    const next = URL.createObjectURL(pic.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [pic]);
  if (!url) return null;
  return <img src={url} alt="" />;
}

export function DayPics({ pics, onRemove }) {
  if (!pics?.length) return null;
  return (
    <div className="day-pics">
      {pics.map((pic) => (
        <figure className="day-pic" key={pic.id}>
          <PicImg pic={pic} />
          <button type="button" className="pic-x" onClick={() => onRemove(pic.id)} aria-label={`Remove ${pic.name}`}>
            ×
          </button>
          <figcaption>
            <time>{clockLabel(pic.taken)}</time>
            {pic.timeSource === 'phone' ? <span>phone clock</span> : null}
            {pic.lat != null ? <span>GPS kept</span> : null}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
