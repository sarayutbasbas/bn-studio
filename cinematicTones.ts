// Swatches represent the shadow, middle and highlight palette. Curve points
// correspond to input levels 0, 64, 128, 192 and 255.
type Recipe = {
  name: string;
  palette: string;
  skin: number;
  curve?: number[];
  grade?: Record<string, number>;
};
export const tones = {
  amber: { name: "Amber & Teal", palette: "#133b42 #b2703c #ffdc9b", skin: 80 },
  olive: { name: "Olive Gold", palette: "#2a3325 #87854e #f3d290", skin: 80 },
  neon: {
    name: "Neon Rain",
    palette: "#101846 #be378c #74e3ed",
    skin: 48,
    curve: [4, 47, 124, 209, 251],
    grade: {
      grade0: 232,
      grade1: 28,
      grade3: 319,
      grade4: 13,
      grade6: 184,
      grade7: 21,
      mixer16: 23,
      mixer22: 18,
      contrast: 6,
      vignette: -14,
    },
  },
  dune: {
    name: "Desert Dust",
    palette: "#483226 #c48a58 #ffe6b7",
    skin: 60,
    curve: [14, 68, 139, 202, 244],
    grade: {
      temp: 12,
      tint: 3,
      sat: -21,
      mixer9: -40,
      mixer10: -38,
      mixer16: -56,
      grade0: 23,
      grade1: 12,
      grade6: 44,
      grade7: 17,
    },
  },
  frost: {
    name: "Polar Dawn",
    palette: "#18384b #84a8b5 #e5f3ff",
    skin: 88,
    curve: [3, 56, 137, 211, 252],
    grade: {
      temp: -14,
      sat: -24,
      mixer4: 19,
      mixer10: -35,
      grade0: 200,
      grade1: 18,
      grade6: 220,
      grade7: 9,
      high: -16,
    },
  },
  rose: {
    name: "Rose Haze",
    palette: "#493455 #dc979c #ffebce",
    skin: 95,
    curve: [18, 80, 146, 205, 247],
    grade: {
      contrast: -8,
      tint: 11,
      vib: 9,
      mixer10: -36,
      grade0: 273,
      grade1: 15,
      grade3: 346,
      grade4: 10,
      grade6: 32,
      grade7: 12,
    },
  },
  noir: {
    name: "Silver Noir",
    palette: "#08090c #77787b #f7f7f7",
    skin: 66,
    curve: [0, 40, 126, 221, 255],
    grade: { mono: 1, mixer5: 20, mixer17: -38, high: -8, vignette: -23 },
  },
  jade: {
    name: "Jade Forest",
    palette: "#102c2b #3e7755 #d8e7ad",
    skin: 82,
    curve: [3, 45, 115, 192, 246],
    grade: {
      grade0: 166,
      grade1: 17,
      grade6: 76,
      grade7: 13,
      mixer9: 35,
      mixer11: -25,
      mixer6: 46,
      mixer16: -30,
      sat: -9,
    },
  },
  bleach: {
    name: "Bleach Bypass",
    palette: "#1a1e21 #807c73 #eff1e7",
    skin: 36,
    curve: [0, 32, 123, 225, 255],
    grade: {
      sat: -58,
      contrast: 11,
      grade0: 208,
      grade1: 8,
      grade6: 46,
      grade7: 6,
      white: 8,
    },
  },
  dusk: {
    name: "Blue Hour",
    palette: "#101936 #485385 #eca180",
    skin: 75,
    curve: [5, 42, 102, 176, 247],
    grade: {
      grade0: 228,
      grade1: 23,
      grade3: 222,
      grade4: 14,
      grade6: 18,
      grade7: 25,
      mixer17: -17,
      mixer4: 17,
      vignette: -17,
    },
  },
  vintage: {
    name: "Faded 70s",
    palette: "#394737 #ca9159 #ffe7a2",
    skin: 53,
    curve: [24, 75, 136, 196, 234],
    grade: {
      grade0: 135,
      grade1: 16,
      grade6: 51,
      grade7: 23,
      temp: 8,
      sat: -15,
      mixer15: -38,
      mixer16: -26,
      grain: 14,
    },
  },
  crimson: {
    name: "Crimson Velvet",
    palette: "#2b1420 #a43140 #f6b48e",
    skin: 70,
    curve: [3, 40, 113, 201, 248],
    grade: {
      grade0: 333,
      grade1: 17,
      grade6: 22,
      grade7: 13,
      mixer1: 28,
      mixer2: -22,
      mixer10: -54,
      mixer16: -49,
      vignette: -20,
    },
  },
} satisfies Record<string, Recipe>;
export type Tone = keyof typeof tones;
export const toneIds = Object.keys(tones) as Tone[];
export function recipe(id: Tone): Recipe {
  return tones[id];
}
