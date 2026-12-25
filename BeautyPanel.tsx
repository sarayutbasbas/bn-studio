import { SecondaryTabs } from "./SecondaryTabs";
import React, { useState, useEffect } from "react";
import {
  Move,
  Sparkles,
  Droplets,
  ScanFace,
  Eye,
  Palette,
  Smile,
  PersonStanding,
  Ban,
  ArrowLeftRight,
  ArrowUpDown,
  Focus,
  MoveUp,
  Sun,
  ZoomIn,
  Contrast,
  Scan,
} from "lucide-react";
import { BeautyPalette } from "./LipPalette";

const colors = {
  toneAmount: [
    "#eee4d6",
    "#f6e2d2",
    "#ffe4d1",
    "#ffdbba",
    "#f2be96",
    "#d9a27a",
    "#b57a59",
    "#89543c",
    "#603929",
  ],
  irisAmount: [
    "#679cbc",
    "#879954",
    "#633b23",
    "#566479",
    "#b5a065",
    "#4b9995",
    "#8776ad",
  ],
  hairAmount: [
    "#dbcbbb",
    "#171315",
    "#c4bfeb",
    "#ab50c8",
    "#5064cf",
    "#ed742f",
    "#92452e",
    "#83445d",
    "#755438",
  ],
};
const groups: [
  string,
  React.ElementType,
  [string, string, React.ElementType, number?][],
][] = [
  ["เรียบเนียน", Sparkles, [
    ["smoothSkin", "ผิวเรียบ", Sparkles, 0],
    ["poreSmooth", "เกลี่ยคงผิว", Focus, 0],
    ["shineCut", "ลดความมัน", Sun, 0],
  ]],
  [
    "โทน",
    Droplets,
    [
      ["toneAmount", "โทน", Palette, 0],
      ["skin", "ความสว่างผิว", Sun],
      ["warmth", "โทนสีผิว", Contrast],
      ["evenSkin", "สีสม่ำเสมอ", Droplets, 0],
    ],
  ],
  [
    "ใบหน้า",
    ScanFace,
    [
      ["faceWidth", "ความกว้าง", ArrowLeftRight],
      ["cheeks", "แก้ม", Smile, 0],
      ["jawAngle", "มุม", Scan],
      ["slimFace", "หน้าเรียว", ScanFace, 0],
      ["chin", "ความยาวคาง", ArrowUpDown],
    ],
  ],
  [
    "ดวงตา",
    Eye,
    [
      ["eyes", "ขนาด", ZoomIn],
      ["eyeDetail", "รายละเอียด", Sparkles, 0],
      ["eyeClarity", "ตาสดใส", Eye, 0],
      ["underEye", "ลดรอยคล้ำ", Sun, 0],
      ["eyeSpace", "ระยะ", ArrowLeftRight],
      ["irisAmount", "สี", Focus, 0],
    ],
  ],
  ["ผม", Hair, [["hairAmount", "สี", Palette, 0]]],
  [
    "จมูก",
    Nose,
    [
      ["noseSize", "ขนาด", ZoomIn],
      ["tipLift", "ยก", MoveUp],
      ["noseLift", "จมูกโด่ง", Nose, 0],
    ],
  ],
  ["ฟัน", Smile, [["teeth", "ทำให้ขาว", Sparkles, 0]]],
  [
    "ริมฝีปาก",
    Lips,
    [
      ["lipHeight", "ความสูง", ArrowUpDown],
      ["lipWidth", "ความกว้าง", ArrowLeftRight],
      ["lips", "ขนาดปาก", Lips],
      ["lipAmount", "ความเข้มสีปาก", Palette, 0],
    ],
  ],
  [
    "ร่างกาย",
    PersonStanding,
    [
      ["arms", "แขนเรียว", PersonStanding, 0],
      ["legs", "ขาเรียว", PersonStanding, 0],
    ],
  ],
  ["แสงใบหน้า", Sun, [
    ["faceFill", "ความสว่าง", Sun],
    ["faceSide", "ซ้าย–ขวา", ArrowLeftRight],
    ["faceUp", "บน–ล่าง", ArrowUpDown],
  ]],
];
function glyph(d) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}
function Nose() {
  return glyph(
    "M11 3 6 15Q4 20 10 19Q12 22 14 19Q20 20 18 15L16 9 M8 17l2 2m6-2-2 2",
  );
}
function Hair() {
  return glyph(
    "M4 20V10a8 8 0 0 1 16 0v10M6 11q7 0 10-5l2 6q0 8-6 9-6-1-6-10Z",
  );
}
export function Lips() {
  return glyph("M2 12Q9 5 12 8Q15 5 22 12Q12 23 2 12ZM2 12Q12 10 22 12");
}
export const beautyKeys = groups.flatMap((g) => g[2].map((item) => item[0]));
const tintKeys = ["toneColor", "hairColor", "irisColor", "lipColor"];
export const beautyFields = [...beautyKeys, ...tintKeys];
export {groups as beautyGroups};

export function BeautyTabs({openWarp,hidden,a,index,choose,scan,finding}) {
  return <SecondaryTabs hidden={hidden} className="beautyTabs" label="หมวดบิวตี้">
    <button onClick={openWarp} data-edited={!!a.warps?.length}>
      <Move/>ปรับรูปอิสระ
    </button>
    {groups.map(([name,Icon,items],i)=>(
      <button key={name} aria-pressed={index===i} className={index===i?"selected":""}
        data-edited={items.some(([k])=>!!a[k])}
        onClick={e=>{
          e.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"});
          choose(i);
        }}>
        <Icon/>{name}
      </button>
    ))}
    <button disabled={finding} onClick={scan}>
      <ScanFace/>{finding?"กำลังตรวจจับ":"ตรวจจับอีกครั้ง"}
    </button>
  </SecondaryTabs>;
}

export function BeautyPanel({
  a,
  change,
  slider,
  index,
  warpPanel,
  skinPanel,
  faces,
  finding,
  proxy,
  cacheHair,
}) {
  const [item, set] = useState(0);
  const [status, report] = useState("");
  const group = groups[index],
    opts = group?.[2],
    opt = opts?.[item];
  const [key, label, , min] = opt ?? [];
  const shades = colors[key],
    colorKey = key?.replace("Amount", "Color");
  const hair = key === "hairAmount";
  useEffect(() => {
    if ((!hair && !a.hairAmount) || a.hairMask || !proxy) return;
    let live = true;
    report("กำลังแยกเส้นผม…");
    import("./portrait")
      .then((m) => m.segmentHair(proxy))
      .then((mask) => {
        if (live) {
          cacheHair(mask);
          report("");
        }
      })
      .catch(() => {
        if (live) report("แยกเส้นผมไม่ได้ ลองเปิดหมวดผมใหม่เมื่อโหลดโมเดลแล้ว");
      });
    return () => {
      live = false;
    };
  }, [hair, proxy, a.hairMask, !!a.hairAmount]);
  if (warpPanel) return warpPanel;
  if (skinPanel) return skinPanel;
  const hairReady = !!a.hairMask && a.portrait?.index !== -1;
  const ready = hair
    ? hairReady
    : group?.[0] === "ร่างกาย"
      ? a.portrait?.limbs?.slice(item ? 4 : 0, item ? 8 : 4).some(Boolean)
      : a.portrait?.facePoints?.length;
  return (
    <div className="beautyPanel">
      {(!group || group[0] !== "ร่างกาย") && faces}
      {group && !ready && (
        <p>
          {hair
            ? status || "ไม่พบใบหน้าในกรอบภาพ"
            : finding
              ? "กำลังตรวจจับ…"
              : group[0] === "ร่างกาย"
                ? "ไม่พบแนวแขนหรือขาที่เลือก"
                : "ไม่พบใบหน้า ลองตรวจจับอีกครั้ง"}
        </p>
      )}
      {group && ready ? (
        <>
          {shades && !hair && key !== "irisAmount" && (
            <div className="beautyColors">
              <button
                aria-label="ไม่ใช้สี"
                aria-pressed={!a[key]}
                onClick={() => change({ [key]: 0, [colorKey]: undefined })}
              >
                <Ban />
              </button>
              {shades.map((color, i) => (
                <button
                  key={color}
                  aria-label={group[0] + " สี " + (i + 1)}
                  aria-pressed={!!a[key] && a[colorKey] === color}
                  onClick={() =>
                    change({ [colorKey]: color, [key]: a[key] || 70 })
                  }
                >
                  <i style={{ backgroundColor: color }} />
                </button>
              ))}
            </div>
          )}
          {(hair || key === "lipAmount" || key === "irisAmount") && (
            <BeautyPalette
              key={key + ":" + a.portrait?.index}
              a={a}
              change={change}
              mode={hair ? "hair" : key === "irisAmount" ? "iris" : "lip"}
              colors={shades}
            />
          )}
          <div
            inert={
              (shades || key === "lipAmount") && !a[colorKey] ? true : undefined
            }
          >
            {slider([
              key,
              label,
              min,
              100,
              1,
              key === "warmth" ? "#6393de,#e39e64" : undefined,
            ])}
          </div>
        </>
      ) : null}
      {opts?.length > 1 && <div className="beautyBar">
        <div className="beautyItems">
          {opts.map(([k, name, Icon], i) => (
              <button
                key={k}
                aria-pressed={i === item}
                data-used={!!a[k]}
                onClick={() => set(i)}
              >
                <Icon />
                {name}
              </button>
            ))}
        </div>
      </div>}
    </div>
  );
}
