export function layout(w, h, { ratio, thickness, limit, cropRatio=0 }) {
  // Preserve the selected crop when padding both axes. The equal and
  // matching-ratio buttons must use identical rounding, including for video.
  if (ratio === -1 && cropRatio > 0) ratio = cropRatio;
  let pad = ratio ? Math.round((Math.min(w, h) * thickness) / 100) : 0;
  let width = w + 2 * pad,
    height = h + 2 * pad;
  if (ratio > 0) {
    width = Math.max(width, Math.round(height * ratio));
    height = Math.max(height, Math.round(width / ratio));
  }
  let k = limit ? Math.min(1, limit / Math.max(width, height)) : 1;
  if (/iPhone|iPad|iPod/.test(navigator.userAgent))
    k = Math.min(
      k,
      Math.sqrt(15990000 / (width * height)),
      8192 / Math.max(width, height),
    );
  return [width, height, w, h].map((x) => Math.max(1, Math.round(x * k)));
}
export function frameImage(source, options) {
  const [width, height, w, h] = layout(source.width, source.height, options);
  if (!options.ratio && width === source.width && height === source.height)
    return source;
  let out = new OffscreenCanvas(width, height),
    ctx = out.getContext("2d")!;
  if (options.ratio) {
    ctx.fillStyle = options.color;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    source,
    Math.floor((width - w) / 2),
    Math.floor((height - h) / 2),
    w,
    h,
  );

  return out;
}

export type VideoBorder = { cropRatio?:number; ratio: number; thickness: number; color: string };
export function videoLayout(w: number, h: number, border?: VideoBorder) {
  if (!border?.ratio) return [w, h, w, h];
  const [width, height, innerW, innerH] = layout(w, h, {
    ...border,
    limit: Math.max(w, h),
  });
  return [width + (width % 2), height + (height % 2), innerW, innerH];
}
