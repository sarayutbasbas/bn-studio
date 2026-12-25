// The current face uses the editor's normal controls. Park the other faces'
// settings by source index so cropping does not renumber their edits.
export function switchFace(a, index: number, fields: string[], keys: string[]) {
  const old = a.portrait.index;
  const others = { ...a.otherFaces };
  const profile = Object.fromEntries(fields.map((k) => [k, a[k]]));
  if (old >= 0 && keys.some((k) => a[k])) others[old] = profile;
  const next = others[index] ?? {};
  delete others[index];
  const skinEdits = { ...a.skinEdits };
  if (skinEdits.hair) {
    skinEdits["hair" + old] = skinEdits.hair;
    delete skinEdits.hair;
  }
  return {
    otherFaces: others,
    skinEdits,
    ...Object.fromEntries(fields.map((k) => [k, next[k]])),
  };
}

const masks = new WeakMap<object, WeakMap<object, any[]>>();
// Assign each segmentation sample to one head in original image coordinates.
// Scale distances by face size and follow the forehead-to-chin axis.
export function faceHair(mask, portrait, img) {
  const faces = portrait?.faces;
  if (!mask || !faces?.length) return mask;
  if (portrait.index < 0) return null;
  if (faces.length === 1) return mask;
  let cache = masks.get(mask);
  if (!cache) masks.set(mask, (cache = new WeakMap()));
  let parts = cache.get(faces);
  if (!parts) {
    const { w, h, alpha } = mask;
    const heads = faces.map(({ facePoints: p }) => {
      const dx = (p[0][0] - p[6][0]) * img.width;
      const dy = (p[0][1] - p[6][1]) * img.height;
      const height = Math.max(1, Math.hypot(dx, dy));
      const width = Math.max(
        height * 0.65,
        Math.hypot(
          (p[4][0] - p[5][0]) * img.width,
          (p[4][1] - p[5][1]) * img.height,
        ),
      );
      return {
        x: p[6][0] * img.width,
        y: p[6][1] * img.height,
        s: dx / height,
        c: dy / height,
        width,
        height,
      };
    });
    parts = heads.map(() => ({ ...mask, alpha: new Uint8Array(w * h) }));
    for (let i = 0; i < alpha.length; i++) {
      if (!alpha[i]) continue;
      const x = (((i % w) + 0.5) * img.width) / w,
        y = ((Math.floor(i / w) + 0.5) * img.height) / h;
      let best = Infinity,
        owner = -1;
      for (let j = 0; j < heads.length; j++) {
        const head = heads[j],
          dx = x - head.x,
          dy = y - head.y;
        const u = (dx * head.c - dy * head.s) / head.width;
        const v = (dx * head.s + dy * head.c) / head.height;
        const score = u * u + (v < 0 ? v * v : 0.35 * v * v);
        if (score < best) {
          best = score;
          owner = j;
        }
      }
      if (owner >= 0) parts[owner].alpha[i] = alpha[i];
    }
    cache.set(faces, parts);
  }
  return parts[portrait.index];
}
