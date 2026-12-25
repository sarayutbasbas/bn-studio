import { payload } from "./PhotoStorage";
async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("StudioBN-collages", 1);
    req.onupgradeneeded = () => {
      for (const name of ["drafts", "covers"])
        req.result.createObjectStore(name);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function read(store: string, id?: string) {
  const db = await database();
  try {
    return await new Promise<any>((resolve, reject) => {
      const table = db.transaction(store).objectStore(store);
      const req = id ? table.get(id) : table.getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
export function getDraft(id: string) {
  return read("drafts", id);
}
export async function writeDraft(
  id: string,
  data: any,
  canvas: HTMLCanvasElement,
) {
  const cover = {
    id,
    time: Date.now(),
    aspect: canvas.width / canvas.height,

    src: canvas.toDataURL("image/jpeg", 0.82),
  };
  await putDraft(id, data, cover);
}

// Keep gallery originals shared until the user removes them from the library.
export async function preserveDraftSources(ids: Set<string>, storedFile: (id:string)=>Promise<File>) {
  for (const cover of await read("covers")) {
    if (!cover.refs?.some(id => ids.has(id))) continue;
    const data = await getDraft(cover.id);
    if (!data) continue;
    for (const source of data.sources) {
      if (source.gallery && !source.backup && ids.has(source.id))
        source.backup = await storedFile(source.id);
    }
    await putDraft(cover.id, data, cover);
  }
}

function containsVideo(data: any) {
  return data.sources.some(({ video, file }) =>
    video || file?.type?.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(file?.name ?? "")
  );
}

// Upgrade just the cover so subsequent library opens never read large draft files.
async function rememberKind(row: any) {
  const db = await database();
  try {
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction("covers","readwrite");
      const table=tx.objectStore("covers");
      const req=table.get(row.id);
      req.onsuccess=()=>{
        if(req.result?.time===row.time && req.result)
          table.put({...req.result,hasVideo:row.hasVideo},row.id);
      };
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
    });
  } finally { db.close(); }
}

async function putDraft(id: string, data: any, cover: any) {
  cover.hasVideo = containsVideo(data);
  cover.refs = data.sources.filter(s => s.gallery && !s.backup).map(s => s.id);
  cover.bytes = payload(data) + payload(cover.src);
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["covers", "drafts"], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore("drafts").put(data, id);
      tx.objectStore("covers").put(cover, id);
    });
  } finally {
    db.close();
  }
}

export async function galleryDrafts() {
  const rows = await read("covers");
  for (const row of rows) {
    if (row.bytes == null || row.hasVideo == null) {
      const data = await getDraft(row.id);
      if (!data) continue;
      row.hasVideo = containsVideo(data);
      await rememberKind(row).catch(()=>{});
      if (row.bytes != null) continue;
      row.bytes = payload(data);
      const img = new Image();
      img.src = row.src;
      await img.decode();
      row.aspect = img.width / img.height;
    }
  }
  return rows
    .filter((c) => c.bytes != null)
    .map((c) => ({
      id: "draft:" + c.id,
      draft: c.id,
      hasVideo: c.hasVideo,
      captured: c.time,
      aspect: c.aspect,
      src: c.src,
      name: "แบบร่างต่อภาพ",
      originalBytes: c.bytes,
      editBytes: payload(c),
    }));
}
export async function deleteDrafts(ids: string[]) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["covers", "drafts"], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      for (const id of ids)
        for (const table of ["covers", "drafts"])
          tx.objectStore(table).delete(id);
    });
  } finally {
    db.close();
  }
}
