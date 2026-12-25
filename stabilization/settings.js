// Copied from StabilizingBN 1.0.82 main.js. Power is applied by sample(), not baked into the path.
export const defaults = {
  originalFiles: 0,
  move: true,
  rotate: true,
  rolling: true,
  power: 18,
  zoom: 200,
  subjectLock: false,
  // Keep IDs 0–3 compatible with StabilizingBN settings.
  profile: 4,
  radius: 0.45,
  limit: 1,
  fill: true,
  readout: 12,
};

export const advancedDefaults = {
  move: defaults.move,
  rotate: defaults.rotate,
  rolling: defaults.rolling,
  zoom: defaults.zoom,
  subjectLock: defaults.subjectLock,
  radius: defaults.radius,
  limit: defaults.limit,
  fill: defaults.fill,
  readout: defaults.readout,
};
