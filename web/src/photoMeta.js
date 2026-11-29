// Read the camera clock and GPS off the original file bytes.
// The file itself is never re-encoded, so the metadata stays on it.

const DATE_IN_TEXT = /(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/g;

function typeSize(type) {
  if (type === 1 || type === 2 || type === 6 || type === 7) return 1;
  if (type === 3 || type === 8) return 2;
  if (type === 4 || type === 9 || type === 11) return 4;
  if (type === 5 || type === 10 || type === 12) return 8;
  return 0;
}

function normalizeStamp(raw) {
  if (typeof raw !== 'string') return null;
  const m = raw.match(/(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const h = Number(m[4]);
  const mi = Number(m[5]);
  const s = Number(m[6]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 60) return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
}

function cleanOffset(raw) {
  if (typeof raw !== 'string') return null;
  const m = raw.match(/^[+-]\d{2}:\d{2}/);
  return m ? m[0] : null;
}

function readIfd(view, le, tiffStart, ifdOff) {
  const map = new Map();
  const abs = tiffStart + ifdOff;
  if (abs + 2 > view.byteLength) return map;
  const n = view.getUint16(abs, le);
  for (let i = 0; i < n; i++) {
    const e = abs + 2 + i * 12;
    if (e + 12 > view.byteLength) break;
    const tag = view.getUint16(e, le);
    const type = view.getUint16(e + 2, le);
    const count = view.getUint32(e + 4, le);
    const size = typeSize(type) * count;
    if (!size || size > 4_000_000) continue;
    let val = e + 8;
    if (size > 4) {
      const ptr = view.getUint32(e + 8, le);
      val = tiffStart + ptr;
    }
    map.set(tag, readValue(view, le, val, type, count));
  }
  return map;
}

function readValue(view, le, offset, type, count) {
  if (offset < 0 || offset + typeSize(type) * count > view.byteLength) return null;
  if (type === 2) {
    let s = '';
    for (let i = 0; i < count; i++) {
      const c = view.getUint8(offset + i);
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    return s;
  }
  if (type === 3 && count === 1) return view.getUint16(offset, le);
  if (type === 4 && count === 1) return view.getUint32(offset, le);
  if (type === 5 || type === 10) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const at = offset + i * 8;
      const num = type === 5 ? view.getUint32(at, le) : view.getInt32(at, le);
      const den = type === 5 ? view.getUint32(at + 4, le) : view.getInt32(at + 4, le);
      out.push(den ? num / den : 0);
    }
    return count === 1 ? out[0] : out;
  }
  return null;
}

function gpsCoord(parts, ref) {
  if (!Array.isArray(parts) || parts.length < 3) return null;
  let v = parts[0] + parts[1] / 60 + parts[2] / 3600;
  if (ref === 'S' || ref === 'W') v = -v;
  if (!Number.isFinite(v)) return null;
  return Math.round(v * 1e6) / 1e6;
}

function parseTiff(view, tiffStart) {
  if (tiffStart + 8 > view.byteLength) return null;
  const order = view.getUint16(tiffStart, false);
  const le = order === 0x4949;
  if (!le && order !== 0x4d4d) return null;
  if (view.getUint16(tiffStart + 2, le) !== 42) return null;
  const ifd0 = view.getUint32(tiffStart + 4, le);
  const root = readIfd(view, le, tiffStart, ifd0);
  const exifPtr = root.get(0x8769);
  const gpsPtr = root.get(0x8825);
  const exif = typeof exifPtr === 'number' ? readIfd(view, le, tiffStart, exifPtr) : new Map();
  const gps = typeof gpsPtr === 'number' ? readIfd(view, le, tiffStart, gpsPtr) : new Map();
  const taken = normalizeStamp(exif.get(0x9003) || exif.get(0x0132) || root.get(0x0132));
  const offset = cleanOffset(exif.get(0x9011));
  const lat = gpsCoord(gps.get(0x0002), gps.get(0x0001));
  const lon = gpsCoord(gps.get(0x0004), gps.get(0x0003));
  if (!taken && lat == null) return null;
  return { taken, offset, lat, lon };
}

function readJpeg(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 2;
  while (o + 4 < bytes.length) {
    if (bytes[o] !== 0xff) return null;
    const marker = bytes[o + 1];
    if (marker === 0xda || marker === 0xd9) return null;
    const len = view.getUint16(o + 2, false);
    if (len < 2 || o + 2 + len > bytes.length) return null;
    if (marker === 0xe1 && len > 8) {
      const start = o + 4;
      if (
        bytes[start] === 0x45 &&
        bytes[start] === 0x45 &&
        bytes[start + 1] === 0x78 &&
        bytes[start + 2] === 0x69 &&
        bytes[start + 3] === 0x66 &&
        bytes[start + 4] === 0 &&
        bytes[start + 5] === 0
      ) {
        const parsed = parseTiff(view, start + 6);
        if (parsed) return parsed;
      }
    }
    o += 2 + len;
  }
  return null;
}

function scanDate(bytes) {
  const text = new TextDecoder('latin1').decode(bytes);
  DATE_IN_TEXT.lastIndex = 0;
  let m = DATE_IN_TEXT.exec(text);
  while (m) {
    const stamp = normalizeStamp(`${m[1]}:${m[2]}:${m[3]} ${m[4]}:${m[5]}:${m[6]}`);
    const year = Number(m[1]);
    if (stamp && year >= 2024 && year <= 2028) return stamp;
    m = DATE_IN_TEXT.exec(text);
  }
  return null;
}

function phoneStamp(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export async function readPhotoMeta(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const jpeg = readJpeg(bytes);
  if (jpeg?.taken) return { ...jpeg, timeSource: 'camera' };
  const scanned = scanDate(bytes);
  if (scanned) {
    return { taken: scanned, offset: jpeg?.offset || null, lat: jpeg?.lat ?? null, lon: jpeg?.lon ?? null, timeSource: 'camera' };
  }
  const taken = phoneStamp(file.lastModified);
  return {
    taken,
    offset: jpeg?.offset || null,
    lat: jpeg?.lat ?? null,
    lon: jpeg?.lon ?? null,
    timeSource: taken ? 'phone' : 'none',
  };
}

export function clockLabel(taken) {
  if (!taken || !taken.includes('T')) return 'no time';
  const [hRaw, m] = taken.slice(11, 16).split(':');
  const h = Number(hRaw);
  const hr = h % 12 || 12;
  return `${hr}:${m} ${h >= 12 ? 'PM' : 'AM'}`;
}
