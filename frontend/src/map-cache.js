// Persistent IndexedDB cache + streaming gzip unpacker for the <12 MiB Meshopt GLB package.
// Stores the compact .bin gzip payload directly in IndexedDB with zero client re-compression overhead.
const dbName = 'zhyz-map';
const storeName = 'models';

function access(key, blob) {
  return new Promise((resolve, reject) => {
    let db, tx, done = false;
    const timer = setTimeout(() => finish(false), blob ? 15000 : 1500);
    function finish(ok, result) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (!ok && tx) {
        try { tx.abort(); } catch {}
      }
      db?.close();
      if (ok) resolve(result);
      else reject(new Error('Map storage unavailable'));
    }
    let open;
    try {
      open = indexedDB.open(dbName, 1);
    } catch {
      return finish(false);
    }
    open.onblocked = open.onerror = () => finish(false);
    open.onupgradeneeded = () => open.result.createObjectStore(storeName);
    open.onsuccess = () => {
      db = open.result;
      if (done) { db.close(); return; }
      db.onversionchange = () => db.close();
      try {
        tx = db.transaction(storeName, blob ? 'readwrite' : 'readonly');
        tx.onabort = () => finish(false);
        const store = tx.objectStore(storeName);
        if (blob) store.clear();
        const req = blob ? store.put(blob, key) : store.get(key);
        tx.oncomplete = () => finish(true, req.result);
      } catch {
        finish(false);
      }
    };
  });
}

async function matchesGzipTrailer(blob, unpackedBytes, crc) {
  if (!(blob instanceof Blob) || blob.size < 18 || blob.size > unpackedBytes) return false;
  const end = new DataView(await blob.slice(-8).arrayBuffer());
  return end.getUint32(0, true) === (crc >>> 0) && end.getUint32(4, true) === (unpackedBytes >>> 0);
}

function verifyGlbHeader(data, expectedSize) {
  const header = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (
    data.byteLength !== expectedSize ||
    header.getUint32(0, true) !== 0x46546c67 ||
    header.getUint32(4, true) !== 2 ||
    header.getUint32(8, true) !== expectedSize
  ) {
    throw new Error('Invalid GLB header');
  }
}

async function readStreamWithProgress(stream, totalBytes, announce, label) {
  const reader = stream.getReader();
  const chunks = [];
  let received = 0;
  let lastPercent = -1;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (totalBytes > 0) {
        const percent = Math.min(100, Math.floor((received / totalBytes) * 100));
        if (percent !== lastPercent) {
          lastPercent = percent;
          announce(`${label}　${percent}%`, percent * 0.82);
        }
      }
    }
  } catch (err) {
    reader.cancel().catch(() => {});
    throw err;
  }
  const out = new Uint8Array(received);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function gunzipToBuffer(packedBlob, unpackedBytes, announce, label) {
  const decodedStream = packedBlob.stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = decodedStream.getReader();
  const data = new Uint8Array(unpackedBytes);
  let count = 0;
  let lastPercent = -1;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (count + value.byteLength > unpackedBytes) {
        throw new Error('Model unpacked overflow');
      }
      data.set(value, count);
      count += value.byteLength;
      if (label) {
        const percent = Math.floor((count / unpackedBytes) * 100);
        if (percent !== lastPercent) {
          lastPercent = percent;
          announce(`${label}　${percent}%`, percent * 0.85);
        }
      }
    }
  } catch (err) {
    reader.cancel().catch(() => {});
    throw err;
  }
  if (count !== unpackedBytes) throw new Error('Model size mismatch');
  verifyGlbHeader(data, unpackedBytes);
  return data.buffer;
}

async function fetchPackedWithRetry(url, packedBytes, announce) {
  // Reuse parallel pre-fetch started in <head> before Three.js finished downloading!
  if (typeof window !== 'undefined' && window.__CAMPUS_PREFETCH__?.url === url) {
    const pre = window.__CAMPUS_PREFETCH__;
    window.__CAMPUS_PREFETCH__ = null;
    try {
      const res = await pre.promise;
      if (res && res.ok && res.body) {
        return await readStreamWithProgress(res.body, packedBytes || Number(res.headers.get('content-length')) || 0, announce, '正在载入校园');
      }
    } catch {
      // Fall through to normal retry loop below.
    }
  }

  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0) {
        announce(`网络波动，正在重试 (${attempt}/2)…`, 5);
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
      const res = await fetch(url, { credentials: 'omit', mode: 'cors' });
      if (!res.ok) throw new Error(`Model HTTP ${res.status}`);
      if (!res.body) return new Uint8Array(await res.arrayBuffer());
      return await readStreamWithProgress(
        res.body,
        packedBytes || Number(res.headers.get('content-length')) || 0,
        announce,
        '正在载入校园'
      );
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export async function loadPublicMap(dataset, announce) {
  const url = dataset.model;
  const unpackedBytes = Number(dataset.bytes);
  const packedBytes = Number(dataset.packedBytes) || 0;
  const crc = Number(dataset.crc);
  const isPackedBin = url.endsWith('.bin') && typeof DecompressionStream === 'function';

  if (isPackedBin && Number.isInteger(crc)) {
    try {
      const cachedBlob = await access(url);
      if (await matchesGzipTrailer(cachedBlob, unpackedBytes, crc)) {
        return await gunzipToBuffer(cachedBlob, unpackedBytes, announce, '正在读取本地缓存地图');
      }
    } catch {
      // Private browsing or empty cache: proceed to edge download.
    }

    announce('正在从边缘节点载入校园…', 0);
    const rawPacked = await fetchPackedWithRetry(url, packedBytes, announce);
    const blob = new Blob([rawPacked], { type: 'application/octet-stream' });
    if (!(await matchesGzipTrailer(blob, unpackedBytes, crc))) {
      throw new Error('Model CRC check failed');
    }
    announce('正在解压几何网格…', 84);
    const buffer = await gunzipToBuffer(blob, unpackedBytes, announce, null);
    // Persist compact 11 MiB blob asynchronously without blocking first render.
    access(url, blob).catch(() => {});
    return buffer;
  }

  // Fallback for raw uncompressed .glb URLs
  announce('正在载入校园…', 0);
  const rawBytes = await fetchPackedWithRetry(url, unpackedBytes, announce);
  verifyGlbHeader(rawBytes, unpackedBytes);
  return rawBytes.buffer;
}
