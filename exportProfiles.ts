export const profiles = {
  original: { label: "ตามต้นฉบับ", short: 0, fps: 0, rate: 0 },
  instagram: { label: "Instagram", short: 1080, fps: 30, rate: 8 },
  tiktok: { label: "TikTok", short: 1080, fps: 30, rate: 10 },
  youtube: { label: "YouTube", short: 2160, fps: 0, rate: 35 },
};
export type Profile = keyof typeof profiles;
export function estimateBytes(duration: number, rate: number) {
  return Math.ceil(((rate + 0.16) * 1e6 * duration) / 8 / 0.98);
}
export async function checkSpace(bytes: number) {
  if (!navigator.storage?.estimate) return;
  const info = await navigator.storage.estimate().catch(() => null);
  if (info?.quota && info.usage != null && info.quota - info.usage < bytes)
    throw Error(
      "พื้นที่เบราว์เซอร์ไม่พอสำหรับไฟล์ประมาณ " +
        Math.ceil(bytes / 1048576) +
        " MB โปรดเพิ่มพื้นที่หรือลดบิตเรต",
    );
}
type Settings = {
  short: number;
  fps: number;
  rate: number;
  webm: boolean;
  hevc: boolean;
  smart: boolean;
  keep: boolean;
  profile: Profile | "custom";
};
const key = "StudioBN.videoExport.v1";
export function lastExport(): Settings {
  const base: Settings = {
    short: 0,
    fps: 0,
    rate: 0,
    webm: false,
    hevc: false,
    smart: true,
    keep: true,
    profile: "original",
  };
  try {
    const x = JSON.parse(localStorage.getItem(key) || "null");
    if (
      x &&
      [0, 360, 480, 720, 1080, 2160].includes(x.short) &&
      [0, 23.976, 24, 25, 29.97, 30, 50, 59.94, 60].includes(x.fps) &&
      Number.isFinite(x.rate) &&
      (x.rate === 0 || (x.rate >= 0.2 && x.rate <= 60)) &&
      ["smart", "keep", "hevc", "webm"].every(
        (k) => typeof x[k] === "boolean",
      ) &&
      [...Object.keys(profiles), "custom"].includes(x.profile)
    )
      return x;
  } catch {}
  return base;
}
export function rememberExport(x: Settings) {
  try {
    localStorage.setItem(key, JSON.stringify(x));
  } catch {}
}

// Downscaling needs fewer bits, but retain more bits per pixel for fine detail.
export function autoMbps(
  sourceMbps: number,
  sw: number,
  sh: number,
  w: number,
  h: number,
) {
  const ratio = Math.min(1, (w * h) / (sw * sh));
  const limit = Math.ceil(w / 16) * Math.ceil(h / 16) <= 1620 ? 4 : 60;
  return Math.min(
    limit,
    Math.max(
      0.2,
      Math.round(Math.min(60, sourceMbps) * ratio ** 0.75 * 10) / 10,
    ),
  );
}
