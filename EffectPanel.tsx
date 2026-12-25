import React from "react";
export const effectTabs = [
  {
    name: "เอฟเฟกต์",
    controls: [
      ["textureAmt", "ความละเอียดพื้นผิว"],
      ["clarity", "ความชัดเจน"],
      ["haze", "ลบหมอก"],
      ["fullBlur", "เบลอทั้งภาพ", 0, 100],
    ],
  },
  {
    name: "ขอบมืด",
    controls: [
      ["vignette", "ขอบมืด"],
      ["midpoint", "จุดกึ่งกลาง", 0],
      ["feather", "ขอบฟุ้ง", 0],
    ],
  },
  {
    name: "หยาบ",
    controls: [
      ["grain", "หยาบ", 0],
      ["grainSize", "ขนาด", 0],
      ["roughness", "ความหยาบ", 0],
    ],
  },
  {
    name: "เรืองรอง",
    controls: [
      ["glow", "เรืองรอง", 0],
      ["glowRange", "ช่วง", 0],
      ["spread", "กระจาย", 0],
    ],
  },
];
export const effectKeys = [
  ...effectTabs.flatMap((t) => t.controls.map(([key]) => String(key))),
  "glowStyle",
];
const cinema = {
  name: "ฟิล์ม",
  controls: [
    ["halation", "Halation", 0],
    ["rolloff", "ไฮไลต์นุ่ม", 0],
    ["protectSkin", "รักษาสีผิว", 0],
    ["skinRange", "ช่วงโทนผิว", 0],
    ["rollStart", "จุดเริ่มไฮไลต์", 30, 95],
    ["haloRadius", "รัศมี Halation", 0],
    ["haloThreshold", "จุดเริ่ม Halation", 0, 95],
  ],
};
export const videoEffectKeys = [
  ...effectKeys,
  "grainMotion",
  ...cinema.controls.map(([key]) => String(key)),
];
export function EffectPanel({ fx, setFx, a, change, sliders, video = false }) {
  const tabs = video
    ? effectTabs
        .map((tab, i) =>
          i === 2
            ? {
                ...tab,
                controls: [
                  ["grain", "เกรน", 0, 100],
                  ...tab.controls.slice(1),
                  ["grainMotion", "เกรนเคลื่อนไหว", 0, 100],
                ],
              }
            : tab,
        )
        .concat(cinema)
    : effectTabs;
  return (
    <>
      <div className="effectTabs toolSegments">
        {tabs.map(({ name }, idx) => (
          <button
            key={name}
            aria-pressed={fx === idx}
            onClick={(e) => {
              setFx(idx);
              e.currentTarget.closest<HTMLElement>(
                ".veControls, .body",
              ).scrollTop = 0;
            }}
          >
            {video && idx === 2 ? "เกรน" : name}
          </button>
        ))}
      </div>
      <div key={fx} className="effectValues">
        {fx === 3 && (
          <label className="glowStyle">
            สไตล์
            <select
              value={a.glowStyle || 0}
              onChange={(e) => change({ glowStyle: +e.target.value })}
            >
              <option value="0">บลูม</option>
              <option value="1">นุ่มนวล</option>
              <option value="2">แสงอุ่น</option>
            </select>
          </label>
        )}
        {sliders(
          tabs[fx].controls.filter(
            (_, index) => fx !== 1 || !index || a.vignette,
          ),
        )}
      </div>
    </>
  );
}
