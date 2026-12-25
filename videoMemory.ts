// deviceMemory is coarse and absent on Safari. Use a conservative mobile
// fallback and keep speculative GPU work separate from export quality.
const nav = globalThis.navigator as Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
};
const mobile = /Android|iPhone|iPad|Mobile/i.test(nav?.userAgent ?? "") ||
  (nav?.maxTouchPoints > 1 && /Macintosh/.test(nav?.userAgent ?? ""));
const ram = nav?.deviceMemory || (mobile ? 4 : 8);
const MiB = 1024 ** 2;
export const videoMemory = {
  frameBytes: (ram <= 2 ? 4 : ram <= 4 ? 8 : 12) * MiB,
  idleMs: ram <= 2 ? 4000 : ram <= 4 ? 8000 : 15000,
  lookAhead: ram <= 2 || nav?.connection?.saveData ? 0 : mobile ? 1 : 4,
  read: { maxCacheSize: (ram <= 2 ? 1 : ram <= 4 ? 2 : 4) * MiB },
};
