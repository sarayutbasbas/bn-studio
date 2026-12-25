// Some Android drivers corrupt chroma when sharing hardware video surfaces
// with GPU canvases. Stage frames through a reusable CPU-backed sRGB canvas
// on older Android releases. Keep WebGL for the actual grading passes.
const android = /Android (\d+)/i.exec(globalThis.navigator?.userAgent ?? "");
export const safeVideoSurface = !!android && Number(android[1]) <= 12;
export const videoSurface: CanvasRenderingContext2DSettings = safeVideoSurface
  ? { willReadFrequently: true, colorSpace: "srgb" }
  : {};
// This is a hint only. The filmstrip falls back to native video seeking
// if the browser cannot supply a software decoder for this codec.
export const stripDecoder = safeVideoSurface
  ? { hardwareAcceleration: "prefer-software" as const }
  : undefined;
