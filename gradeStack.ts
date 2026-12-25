import type { Grade } from "./videoGrade";
export type ColorNode = {
  name?: string;
  matchReport?: {
    reference: string;
    score?: ReturnType<typeof import("./colorMatch").matchScore>;
  };
  locked?: boolean;
  disabled?: boolean;
  global: Record<string, number>;
  curves?: number[][][];
  preset?: {
    id: string;
    amount: number;
    base: Record<string, any>;
    target: Record<string, any>;
  };
};

// The selected node stays at the root for compatibility with existing edits.
export function nodes(g: Grade): ColorNode[] {
  const { name, locked, disabled, global, curves, preset, matchReport } = g;
  return [
    ...(g.upstream ?? []),
    { name, locked, disabled, global, curves, preset, matchReport },
    ...(g.downstream ?? []),
  ];
}
export function selectNode(g: Grade, list: ColorNode[], index: number): Grade {
  const { name, locked, disabled, global, curves, preset, matchReport } =
    list[index];
  return {
    ...g,
    name,
    locked,
    disabled,
    global,
    curves,
    preset,
    matchReport,
    upstream: list.slice(0, index),
    downstream: list.slice(index + 1),
  };
}
export function enabled(n: ColorNode) {
  return (
    !n.disabled &&
    n.global.nodeOpacity !== 0 &&
    (!!n.curves ||
      Object.keys(n.global).some((key) => {
        // These fields configure an effect but cannot change pixels by themselves.
        if (key.startsWith("pro"))
          return (
            key === "proInput" ||
            key === "proMaskPreview" ||
            key.startsWith("proK") ||
            !!(
              n.global.proPicked &&
              (n.global.proShift || n.global.proBoost || n.global.proLift)
            )
          );
        if (key === "nodeOpacity" || /^(cm[0-9]+|anchor[012])$/.test(key))
          return false;
        if (key === "haloRadius" || key === "haloThreshold")
          return !!n.global.halation;
        if (key === "skinRange") return !!n.global.protectSkin;
        if (key === "rollStart") return !!n.global.rolloff;
        if (key === "matchLight" || key === "matchColor")
          return !!n.global.matchStrength;
        if (key === "grainMotion" || key === "grainSize" || key === "roughness")
          return !!n.global.grain;
        if (key === "glowRange" || key === "spread") return !!n.global.glow;
        if (key === "midpoint" || key === "feather") return !!n.global.vignette;
        if (key === "matchStrength") return !!n.global.matchStrength;
        return true;
      }))
  );
}

export const MAX_NODES = 10;

// Fold adjacent, unmodified CineDesk corrections into the next colour pass.
// Keep the stored stack intact. Spatial effects need their own input texture.
// Recipes are immutable. Keep a weakly keyed plan for repeated UI renders
// and the video pipeline. Callers may append an output pass to their copy.
const plans = new WeakMap<Grade, ColorNode[]>();
export function renderNodes(g: Grade): ColorNode[] {
  const hit = plans.get(g);
  if (hit) return hit.slice();
  const active = combineComponents(nodes(g).filter(enabled));
  const result: ColorNode[] = [];
  const pure = (n: ColorNode | undefined, k: string) =>
    n && !n.curves && Object.keys(n.global).length === 1 && k in n.global;
  for (let i = 0; i < active.length; i++) {
    if (pure(active[i], "cineLift") && pure(active[i + 1], "cineSkin")) {
      const lift = active[i].global.cineLift,
        skin = active[i + 1].global.cineSkin;
      const film = active[i + 2];
      if (
        film &&
        Object.keys(film.global).every((k) =>
          /^(cineAmber|cineOlive|cineToe|contrast|high|shadow|white|black|temp|tint|vib|sat|grade\d+|mixer\d+|vignette|mono|grain)$/.test(
            k,
          ),
        )
      ) {
        result.push({
          ...film,
          global: { ...film.global, preLift: lift, preSkin: skin },
        });
        i += 2;
      } else {
        result.push({ global: { cineLift: lift, cineSkin: skin } });
        i++;
      }
    } else if (
      pure(active[i], "exposure") &&
      active[i + 1] &&
      !active[i + 1].curves &&
      Object.keys(active[i + 1].global).every((k) =>
        /^(temp|tint|contrast|high|shadow|white|black|softLight|haze|sat|vib|exposure)$/.test(
          k,
        ),
      )
    ) {
      // Retain the RGBA8 intermediate clamp and rounding inside the shader.
      result.push({
        global: {
          ...active[i + 1].global,
          preExposure: active[i].global.exposure,
        },
      });
      i++;
    } else result.push(active[i]);
  }
  plans.set(g, result);
  return result.slice();
}

// An editable match stores the same fit on each component so removing any
// component (even the first one) leaves the remaining components independent.
export const matchRoles = [
  "White Balance",
  "Exposure & Contrast",
  "Tonal Match",
  "Color Palette",
  "Cinematic Look",
  "Skin Protection",
];
export function expandMatch(g: Grade, index: number) {
  const list = nodes(g),
    origin = list[index],
    group = Date.now();
  if (list.length + 5 > MAX_NODES || origin.locked || origin.global.cm112)
    return;
  list.splice(
    index,
    1,
    ...matchRoles.map((name, i) => ({
      ...(i === 0 ? origin : { disabled: origin.disabled }),
      matchReport: origin.matchReport,
      name: "0" + (i + 1) + "  " + name,
      global: {
        ...Object.fromEntries(
          Object.entries(origin.global).filter(
            ([k]) => !i || /^(cm\d+|anchor0|match\w+)$/.test(k),
          ),
        ),
        cm112: i + 1,
        cm113: group,
      },
    })),
  );
  return selectNode(g, list, index);
}
const componentKey = /^(cm\d+|match\w+|anchor0)$/;
const corrections = new WeakMap<ColorNode["global"], ColorNode["global"]>();
export function combineComponents(input: ColorNode[]) {
  const out: ColorNode[] = [];
  for (let i = 0; i < input.length;) {
    const first = input[i],
      id = first.global.cm113;
    if (!id) {
      out.push(first);
      i++;
      continue;
    }
    const m = { ...first.global },
      amount = Array(7).fill(0);
    const extra: ColorNode[] = [];
    while (i < input.length && input[i].global.cm113 === id) {
      const n = input[i++],
        v = n.global;
      amount[v.cm112] = Math.min(
        1,
        amount[v.cm112] + (v.nodeOpacity ?? 100) / 100,
      );
      let global = corrections.get(v);
      if (!global) {
        global = {};
        for (const k in v) if (!componentKey.test(k)) global[k] = v[k];
        corrections.set(v, global);
      }
      if (n.curves || Object.keys(global).some((k) => k !== "nodeOpacity"))
        extra.push({ ...n, global });
    }
    // Partition the OKLab fit before LUT construction. User corrections
    // remain normal passes in stack order, with their own opacity.
    m.nodeOpacity = 100;
    m.cm101 *= amount[6];
    if (amount.slice(1).some((x) => x !== 1))
      for (let scene = 0; scene <= (m.cm200 || 0); scene++) {
        const key = (k: number) =>
          "cm" + (scene ? 202 + (scene - 1) * 100 + k : k + 13);
        const pivot = m[key(13)],
          slope =
            (m[key(16)] - m[key(10)]) / Math.max(0.01, m[key(7)] - m[key(1)]);
        for (let k = 9; k < 18; k++) {
          const linear = pivot + slope * (m[key(k - 9)] - m[key(4)]);
          if (amount[2] !== 1 || amount[3] !== 1)
            m[key(k)] = linear * amount[2] + (m[key(k)] - linear) * amount[3];
        }
        for (let k = 18; k < 63; k++)
          m[key(k)] *= amount[k < 20 ? 1 : k < 38 ? 5 : 4];
        for (let k = 63; k < 87; k += 6)
          for (let j = 3; j < 6; j++)
            if (m[key(k + j)]) m[key(k + j)] *= amount[k === 81 ? 6 : 4];
      }
    for (let j = 0; j < (m.cm119 || 0); j++)
      m["cm" + (126 + j * 7)] *= amount[4];
    const global: ColorNode["global"] = {};
    for (const k in m) if (componentKey.test(k)) global[k] = m[k];
    out.push({ global }, ...extra);
  }
  return out;
}
