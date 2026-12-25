import piexif from "piexifjs";

// Canvas encoders strip EXIF. Rebuild the camera IFD without the original
// thumbnail, which could reveal cropped or retouched content.
export async function preserve(
  file: File,
  blob: Blob,
  width: number,
  height: number,
) {
  try {
    const header = new Uint8Array(
      await file.slice(0, 1024 * 1024).arrayBuffer(),
    );
    let raw: Uint8Array | undefined;
    if (header[0] === 137 && header[1] === 80) {
      const view = new DataView(header.buffer);
      for (let i = 8; i + 12 <= header.length;) {
        const length = view.getUint32(i);
        if (i + length + 12 > header.length) break;
        if (view.getUint32(i + 4) === 0x65584966) {
          raw = new Uint8Array(6 + length);
          raw.set([69, 120, 105, 102, 0, 0]);
          raw.set(header.subarray(i + 8, i + 8 + length), 6);
          break;
        }
        i += length + 12;
      }
    } else if (header[0] === 255 && header[1] === 216) {
      for (let i = 2; i + 10 < header.length && header[i] === 255;) {
        const size = header[i + 2] * 256 + header[i + 3];
        if (size < 2 || header[i + 1] === 218) break;
        if (
          header[i + 1] === 225 &&
          String.fromCharCode(...header.slice(i + 4, i + 8)) === "Exif"
        ) {
          raw = header.slice(i + 4, i + 2 + size);
          break;
        }
        i += 2 + size;
      }
    }
    if (!raw) return blob;
    const meta = piexif.load(
      Array.from(raw, (v) => String.fromCharCode(v)).join(""),
    );
    meta.thumbnail = null;
    meta["1st"] = {};
    Object.assign(meta["0th"], { 256: width, 257: height, 274: 1 });
    Object.assign(meta.Exif, { 40962: width, 40963: height, 40961: 1 });
    delete meta.Exif[37500];
    const data = Uint8Array.from(piexif.dump(meta) as string, (c) =>
      c.charCodeAt(0),
    );
    if (blob.type === "image/jpeg" && data.length <= 65533) {
      const n = data.length + 2;
      return new Blob(
        [
          blob.slice(0, 2),
          new Uint8Array([255, 225, n >> 8, n & 255]),
          data,
          blob.slice(2),
        ],
        { type: blob.type },
      );
    }
    if (blob.type === "image/png") {
      const chunk = new Uint8Array(data.length + 6),
        view = new DataView(chunk.buffer);
      view.setUint32(0, data.length - 6);
      chunk.set([101, 88, 73, 102], 4);
      chunk.set(data.subarray(6), 8);
      let crc = -1;
      for (const byte of chunk.subarray(4, -4)) {
        crc ^= byte;
        for (let j = 0; j < 8; j++)
          crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
      view.setUint32(chunk.length - 4, ~crc);
      return new Blob([blob.slice(0, 33), chunk, blob.slice(33)], {
        type: blob.type,
      });
    }
  } catch {
    /* Malformed camera tags should never prevent saving the image. */
  }
  return blob;
}
