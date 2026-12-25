export function format(bytes?: number) {
  if (bytes === 0) return "0 KB";
  if (bytes == null) return "—";
  const unit = bytes >= 1024 ** 3 ? 3 : bytes >= 1024 ** 2 ? 2 : 1;
  return (
    (bytes / 1024 ** unit).toLocaleString("th-TH", {
      maximumFractionDigits: 1,
    }) +
    " " +
    ["", "KB", "MB", "GB"][unit]
  );
}
// Count shared buffers once within each structured-clone record.
const encoder = new TextEncoder();
export function payload(value, seen = new WeakSet()) {
  if (typeof value === "string") return encoder.encode(value).length;
  if (value === null || value === undefined) return 0;
  if (typeof value !== "object") return 8;
  if (seen.has(value)) return 0;
  seen.add(value);
  if (value instanceof ImageData) return payload(value.data, seen);
  if (value instanceof Blob) return value.size;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return payload(value.buffer, seen);
  let size = 0;
  for (const key of Object.keys(value))
    size += key.length + payload(value[key], seen);
  return size;
}
export function editSize(row) {
  const seen = new WeakSet();
  const ai =
    payload(row.a?.expansion, seen) + payload(row.a?.aiFlash, seen) + payload(row.a?.peopleRemoval, seen);
  const current = payload(row.a, seen);
  const history = payload(row.past, seen) + payload(row.future, seen);
  return { current, ai, history, total: ai + current + history };
}
export const originalSize = (row) =>
  row?.file?.size ?? row?.bytes?.byteLength ?? 0;
export const previewSize = (row) => payload([row.thumb, row.previewThumb]);
export function storageError(error) {
  const cause = error?.inner ?? error;
  if (
    cause?.name === "QuotaExceededError" ||
    error?.name === "QuotaExceededError"
  )
    return "พื้นที่เบราว์เซอร์ไม่พอ บันทึกไม่ได้ · ดูพื้นที่ใน About";
  if (cause?.name === "DataCloneError")
    return "บันทึกไม่ได้ เพราะข้อมูลการแต่งบางส่วนจัดเก็บไม่ได้";
  if (cause?.name === "AbortError") return "การบันทึกถูกขัดจังหวะ โปรดลองอีกครั้ง";
  return "บันทึกไม่ได้ · " + (cause?.name || "ไม่ทราบสาเหตุ");
}

export function photoBytes(photo) {
  if (photo.originalBytes == null || photo.editBytes == null) return null;
  return photo.originalBytes + photo.editBytes + previewSize(photo);
}

export function orderPhotos(photos, mode: string) {
  const bySize = mode === "largest" || mode === "smallest";
  const direction = mode === "oldest" || mode === "smallest" ? -1 : 1;
  const sizes = bySize ? new Map(photos.map(p => [p, photoBytes(p)] as const)) : null;
  return [...photos].sort((a,b) => {
    if (sizes) {
      const x = sizes.get(a) as number | null, y = sizes.get(b) as number | null;
      if ((x == null) !== (y == null)) return x == null ? 1 : -1;
      if (x !== y) return direction * (y - x);
    }
    return direction * ((b.captured || 0) - (a.captured || 0) || b.id.localeCompare(a.id));
  });
}
