import React, { useMemo, useState } from "react";
import { PresetBrowser } from "./PresetBrowser";
import { presets } from "./builtInPresets";
import { albums } from "./PresetAlbums";
import { blendPreset } from "./PresetStrength";
import { ResetButton } from "./ResetButton";
import { ThumbRange } from "./MaskInput";
import { defaults } from "./engine";
import { light, colors } from "./adjustmentControls";
import { videoEffectKeys as effectKeys } from "./EffectPanel";
import type { Grade } from "./videoGrade";

const keys = new Set(
  [...light, ...colors]
    .map(([k]) => String(k))
    .concat(
      effectKeys,
      ["mono", "blend", "balance"],
      Array.from({ length: 24 }, (_, i) => "mixer" + i),
      Array.from({ length: 12 }, (_, i) => "grade" + i),
    ),
);
export function videoLook(settings) {
  const global = Object.fromEntries(
    Object.entries<number>(settings).filter(
      ([k, v]) => keys.has(k) && Number.isFinite(v) && v !== (defaults[k] ?? 0),
    ),
  );
  const curves =
    settings.curves &&
    JSON.stringify(settings.curves) !== JSON.stringify(defaults.curves)
      ? settings.curves
      : undefined;
  return { global, curves };
}
function flat(g: Grade) {
  return { ...g.global, curves: g.curves ?? defaults.curves };
}
function shared(p) {
  return p.matchLut ? p : { ...p, settings: flat(videoLook(p.settings)) };
}
export function mergeVideoPreset(old, look) {
  return {
    ...Object.fromEntries(
      Object.entries(old).filter(([k]) => !keys.has(k) && k !== "curves"),
    ),
    ...flat(videoLook(look)),
  };
}
const cinema = {
  "Amber Coast": {
    temp: 10,
    contrast: 12,
    high: -24,
    shadow: 9,
    vib: 12,
    grade0: 193,
    grade1: 15,
    grade6: 36,
    grade7: 20,
    vignette: -9,
  },
  "Midnight Neon": {
    temp: -9,
    tint: 6,
    contrast: 18,
    black: -8,
    high: -17,
    grade0: 223,
    grade1: 25,
    grade6: 326,
    grade7: 14,
    mixer13: 18,
  },
  Porcelain: {
    exposure: 0.16,
    softLight: 8,
    high: -28,
    shadow: 15,
    sat: -10,
    mixer5: 8,
    grade0: 212,
    grade1: 7,
    grade6: 34,
    grade7: 12,
  },
  "Desert 35": {
    temp: 15,
    contrast: 14,
    high: -30,
    sat: -14,
    grade0: 32,
    grade1: 9,
    grade6: 44,
    grade7: 18,
    grain: 9,
    curves: [
      [
        [0, 11],
        [60, 55],
        [180, 190],
        [255, 246],
      ],
      ...defaults.curves.slice(1),
    ],
  },
  "Pacific Fog": {
    temp: -12,
    shadow: 18,
    contrast: -6,
    high: -15,
    sat: -22,
    grade0: 186,
    grade1: 14,
    grade6: 215,
    grade7: 6,
  },
  "Olive Street": {
    contrast: 13,
    tint: -4,
    high: -18,
    mixer9: -28,
    mixer10: -20,
    mixer16: -26,
    grade0: 158,
    grade1: 11,
    grade6: 48,
    grade7: 14,
  },
  "Silver Noir": {
    mono: 1,
    contrast: 24,
    high: -20,
    shadow: 7,
    black: -11,
    grain: 10,
    vignette: -14,
  },
  "Velvet Dusk": {
    contrast: 8,
    black: 6,
    high: -25,
    sat: -9,
    grade0: 259,
    grade1: 18,
    grade6: 23,
    grade7: 19,
  },
};
const collections = { แนะนำ: presets, Cinematic: cinema, ...albums };
const built = Object.entries(collections).flatMap(([group, entries]) =>
  Object.entries(entries).map(([name, settings]) =>
    shared({ group, name, settings, builtin: true }),
  ),
);
const keyOf = (p) => JSON.stringify([p.builtin ? p.group : null, p.name]);
const local = {};
export function VideoPresets({
  luts,
  lutPanel,
  frame,
  photo,
  library,
  grade,
  preview,
  finish,
  host,
}) {
  const [album, setAlbum] = useState("categories");
  const saved = useMemo(() => library.saved.map(shared), [library.saved]);
  const items =
    album === "mine"
      ? saved.filter((p) => !p.album)
      : album.startsWith("user:")
        ? saved.filter((p) => p.album === album.slice(5))
        : built.filter((p) => p.group === album);
  const [base] = useState(
    () =>
      grade.preset?.base ?? {
        ...flat(grade),
        lut: grade.lutName,
        intensity: grade.lutAmount,
      },
  );
  const withLut = (settings) => ({
    cube: luts.find((l) => l.name === settings.lut),
    lutName: settings.lut,
    lutAmount: settings.intensity,
  });
  const selected = (p) => grade.preset?.id === keyOf(p);
  function apply(id, target, amount) {
    preview({
      ...grade,
      ...videoLook(blendPreset(base, target, amount)),
      ...withLut(target.lut ? blendPreset(base, target, amount) : base),
      preset: { id, target, base, amount },
    });
  }
  const reset = () =>
    preview({
      ...grade,
      ...videoLook(base),
      ...withLut(base),
      preset: undefined,
    });
  const amount = grade.preset?.amount;
  const adjust = (n) => apply(grade.preset.id, grade.preset.target, n);
  const original = (p) => library.saved.find((item) => item.name === p.name);
  return (
    <PresetBrowser
      {...{ album, setAlbum, items, saved, selected, keyOf, local, host }}
      groups={Object.entries(collections)}
      mine={library.mine}
      luts={luts}
      lutPanel={lutPanel}
      photo={frame}
      fallback={photo.src}
      save={async (p) => {
        const group = await library.save(
          p ? original(p) : undefined,
          flat(grade),
          album,
        );
        if (typeof group === "string")
          setAlbum(group ? "user:" + group : "mine");
      }}
      update={(p) => library.update(original(p), flat(grade))}
      remove={async (p) => {
        if ((await library.remove(p)) && items.length === 1) setAlbum("yours");
      }}
      exportLook={(p) => library.exportLook(p.builtin ? p : original(p))}
      choose={(p) => apply(keyOf(p), p.settings, 100)}
      reset={grade.preset ? <ResetButton name="พรีเซ็ต" reset={reset} /> : null}
      active={
        grade.preset && (
          <div className="activePreset">
            <div className="slider thumbOnly">
              <span>
                จำนวน<output>{amount}</output>
              </span>
              <ThumbRange
                label="จำนวน"
                min={0}
                max={200}
                step={1}
                value={amount}
                gradient={undefined}
                set={adjust}
                reset={() => adjust(100)}
                end={() => {}}
              />
            </div>
          </div>
        )
      }
      finish={(ok) =>
        finish(
          ok,
          amount === 0
            ? {
                ...grade,
                ...videoLook(base),
                ...withLut(base),
                preset: undefined,
              }
            : grade,
        )
      }
    />
  );
}
