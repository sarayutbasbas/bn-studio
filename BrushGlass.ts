// Mask strokes store the diameter as a percentage of the shorter image side.
export function maskRadius(diameter:number, width:number, height:number) {
  return diameter * Math.min(width,height) / 200;
}

export const glassSize = 168;
export const glassPixels = (glassSize - 4) * 2;

// The image and the ring must use exactly the same transform. Fit the entire
// dab with surrounding context, even on a pinched photo or a large brush.
export function drawGlass(glass:HTMLCanvasElement, layers:(HTMLCanvasElement|HTMLVideoElement)[],
  u:number, v:number, width:number, height:number, radius:number) {
  if (!width || !height || !radius) return;
  const ctx = glass.getContext("2d")!;
  const center = glass.width / 2;
  // Magnify fine brushes (especially lips) enough to distinguish the ring
  // from the center dot, without changing the stroke on the photo.
  const scale = Math.max(center * .30 / radius, Math.min(8, center * .46 / radius));
  const w = width * scale, h = height * scale;
  ctx.fillStyle = "#171719";
  ctx.fillRect(0,0,glass.width,glass.height);
  for (const layer of layers) {
    const sw = layer instanceof HTMLVideoElement ? layer.videoWidth : layer.width;
    const sh = layer instanceof HTMLVideoElement ? layer.videoHeight : layer.height;
    const rx = center * sw / w, ry = center * sh / h;
    if (rx && ry) ctx.drawImage(layer, u*sw-rx, v*sh-ry, 2*rx, 2*ry, 0, 0, glass.width, glass.height);
  }
  ctx.beginPath();
  ctx.arc(center,center,radius*scale,0,2*Math.PI);
  ctx.strokeStyle = "#000b";
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 3;
  ctx.stroke();
  if (radius*scale > 10) {
    ctx.beginPath();
    ctx.arc(center,center,3,0,Math.PI*2);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.strokeStyle = "#0009";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
