// Bump the database version when motion coordinates or the tracker change.
const budget = 64 * 1024 * 1024;
async function transaction(mode, work) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("StabilizingBN-analysis", 3);
    req.onupgradeneeded = () => {
      for (const name of ["index", "clips"]) {
        if (req.result.objectStoreNames.contains(name)) req.result.deleteObjectStore(name);
        req.result.createObjectStore(name);
      }
    };
    req.onblocked = () => reject(new Error("Analysis storage blocked"));
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(["index", "clips"], mode);
      tx.onabort = () => reject(tx.error);
      const result = work(tx.objectStore("index"), tx.objectStore("clips"));
      tx.oncomplete = () => resolve(result?.result);
    });
  } finally { db.close(); }
}
export const entries = () => transaction("readonly", index => index.getAll());
export const lookup = key => transaction("readonly", (_, clips) => clips.get(key));
export const clearAnalysis = () => transaction("readwrite", (index, clips) => {
  index.clear();
  clips.clear();
});

export function storeAnalysis(clip, frames) {
  const { key, size, cacheBytes } = clip;
  const bytes = cacheBytes + frames.reduce((sum, f) => sum + f.rgb.byteLength, 0);
  if (bytes > budget) return;
  return transaction("readwrite", (index, clips) => {
    const req = index.getAll();
    req.onsuccess = () => {
      let remaining = budget - bytes, slots = 5;
      for (const row of req.result.sort((a, b) => b.date - a.date)) {
        if (row.key === key) continue;
        if (row.bytes <= remaining && slots > 0) {
          remaining -= row.bytes;
          slots--;
        } else {
          index.delete(row.key);
          clips.delete(row.key);
          clips.delete("proxy:" + row.key);
        }
      }
      clips.delete("proxy:" + key);
      index.put({ key, size, bytes, date: Date.now() }, key);
      clips.put({ clip, frames }, key);
    };
  });
}

// Half-size RGB previews only, never the original file or audio.
export function pack(image, t) {
  const w = Math.ceil(image.width / 2), h = Math.ceil(image.height / 2);
  const rgb = new Uint8Array(w * h * 3);
  let dst = 0;
  for (let y = 0; y < image.height; y += 2)
    for (let x = 0; x < image.width; x += 2) {
      const i = (y * image.width + x) * 4;
      rgb[dst++] = image.data[i];
      rgb[dst++] = image.data[i + 1];
      rgb[dst++] = image.data[i + 2];
    }
  return { w, h, rgb, t };
}

export function unpack({ w, h, rgb, t }) {
  const scrub = new ImageData(w, h);
  for (let i = 0, j = 0; i < rgb.length; i += 3) {
    scrub.data[j++] = rgb[i];
    scrub.data[j++] = rgb[i + 1];
    scrub.data[j++] = rgb[i + 2];
    scrub.data[j++] = 255;
  }
  return { scrub, t };
}

// Keep the proxy separate so loading a motion path never fetches video bytes.
// Evict only old proxies here, preserving analysis results and the 64 MiB cap.
export function storeProxy(key, data) {
  return transaction("readwrite", (index, clips) => {
    const req = index.getAll();
    req.onsuccess = () => {
      const rows = req.result.sort((a,b) => a.date - b.date);
      const owner = rows.find(row => row.key === key);
      if (!owner) return;
      const size = data.bytes.byteLength;
      let total = rows.reduce((n,row) => n + row.bytes, 0) + size - (owner.proxyBytes || 0);
      if (rows.reduce((n,row) => n + row.bytes - (row.proxyBytes || 0), 0) + size > budget) return;
      for (const row of rows) {
        if (total <= budget) break;
        if (!row.proxyBytes || row === owner) continue;
        total -= row.proxyBytes;
        row.bytes -= row.proxyBytes;
        row.proxyBytes = 0;
        clips.delete("proxy:" + row.key);
        index.put(row, row.key);
      }
      owner.bytes += size - (owner.proxyBytes || 0);
      owner.proxyBytes = size;
      index.put(owner, key);
      clips.put(data, "proxy:" + key);
    };
  });
}
