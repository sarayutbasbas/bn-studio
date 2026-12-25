export type BlendCache = {
  tile: HTMLCanvasElement;
  source?: CanvasImageSource;
  position?: object;
  bounds?: string;
  masks?: CanvasGradient[];
};

export function blendRadius(
  rects: readonly (readonly number[])[],
  w: number,
  h: number,
  feather: number,
) {
  return Math.ceil(
    (feather / 100) *
      Math.min(
        Math.min(w, h) * 0.1,
        ...rects.map((c) => Math.min(c[2], c[3]) * 0.45),
      ),
  );
}

export function margins(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  W: number,
  H: number,
) {
  return {
    left: x ? r : 0,
    top: y ? r : 0,
    right: x + w < W - 0.001 ? r : 0,
    bottom: y + h < H - 0.001 ? r : 0,
  };
}
// A box-filtered rectangle has separable horizontal and vertical ramps.
// Adjacent weights add up to one even at a T junction or four-way corner.
export function blendTile(
  ctx: CanvasRenderingContext2D,
  tile: HTMLCanvasElement,
  image: CanvasImageSource & { width: number; height: number },
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  position: { x: number; y: number; z: number },
  cache?: BlendCache,
) {
  const { left, top, right, bottom } = margins(
    x,
    y,
    w,
    h,
    r,
    ctx.canvas.width,
    ctx.canvas.height,
  );
  const width = w + left + right,
    height = h + top + bottom;
  const bounds = [width, height, left, top, right, bottom].join(",");
  if (
    !cache ||
    cache.source !== image ||
    cache.position !== position ||
    cache.bounds !== bounds
  ) {
    const { x: px, y: py, z: zoom } = position;
    if (tile.width !== width) tile.width = width;
    if (tile.height !== height) tile.height = height;
    const layer = tile.getContext("2d")!;
    layer.globalCompositeOperation = "source-over";
    layer.clearRect(0, 0, width, height);
    const scale = Math.max(width / image.width, height / image.height) * zoom;
    const iw = image.width * scale,
      ih = image.height * scale;
    layer.imageSmoothingQuality = "high";
    layer.drawImage(image, (width - iw) * px, (height - ih) * py, iw, ih);
    layer.globalCompositeOperation = "destination-in";
    const masks: CanvasGradient[] =
      cache?.bounds === bounds && cache.masks ? cache.masks : [];
    function mask(horizontal: boolean, start: number, end: number) {
      if (!start && !end) return;
      const length = horizontal ? width : height;
      const gradient = layer.createLinearGradient(
        0,
        0,
        horizontal ? width : 0,
        horizontal ? 0 : height,
      );
      gradient.addColorStop(0, start ? "transparent" : "black");
      gradient.addColorStop((2 * start) / length, "black");
      gradient.addColorStop(1 - (2 * end) / length, "black");
      gradient.addColorStop(1, end ? "transparent" : "black");
      masks.push(gradient);
    }
    if (!masks.length) {
      mask(true, left, right);
      mask(false, top, bottom);
    }
    for (const gradient of masks) {
      layer.fillStyle = gradient;
      layer.fillRect(0, 0, width, height);
    }
    if (cache) Object.assign(cache, { source: image, position, bounds, masks });
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(tile, x - left, y - top);
}
