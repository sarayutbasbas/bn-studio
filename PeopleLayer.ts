export function applyPeople(source: ImageBitmap, patch: ImageData) {
  const canvas = new OffscreenCanvas(source.width, source.height);
  const layer = new OffscreenCanvas(patch.width, patch.height);
  layer.getContext("2d")!.putImageData(patch, 0, 0);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0);
  ctx.drawImage(layer, 0, 0, source.width, source.height);
  return canvas.transferToImageBitmap();
}
