import {videoSections} from "./videoClipboard";
import { surfaceDefaults } from "./surfaces";
import { beautyFields } from "./BeautyPanel";
import React, { useState } from "react";
import { Check, X } from "lucide-react";
const groups = {
  ครอบตัดและขยาย:
    "distortion tiltV tiltH projection stretch scaleDelta shiftX shiftY crop ratio cropLabel cropSource x y mirror angle rotation freeAngle expand fill",
  แสง: "exposure softLight contrast high shadow white black curves",
  สี:
    "temp tint vib sat mono blend balance " +
    [...Array(24)]
      .map((_, i) => "mixer" + i)
      .concat([...Array(12)].map((_, i) => "grade" + i))
      .join(" "),
  เบลอ: "blur blurPower blurFilter blurAngle lensShape",
  เอฟเฟกต์:
    Object.keys(surfaceDefaults).join(" ") +
    " surfaceId textureAmt clarity haze fullBlur vignette midpoint feather grain glow grainSize roughness glowRange spread glowStyle",
  รายละเอียด: "sharp noise",

  "โปรไฟล์ LUT": "lut intensity",
  มาสกิ้ง: "masks",
  รีทัช: "spots",
  บิวตี้: beautyFields.join(" "),
};
const categories = Object.keys(groups);
const detectors = new Map([
  ["เลือกคน", "people"],
  ["เลือกตัวแบบ", "subject"],
  ["AI เลือกตัวแบบ", "smartSubject"],
  ["เลือกท้องฟ้า", "sky"],
  ["เลือกพื้นหลัง", "background"],
  ["เลือกใบหน้า", "face"],
  ["เลือกริมฝีปาก", "lips"],
]);
export function maskRecipes(masks = []) {
  return masks.flatMap(({ ai, strokes, detector, ...settings }: any) => {
    const kind = detectors.get(settings.name);
    return kind && (ai || detector === kind)
      ? [{ ...settings, detector: kind }]
      : [];
  });
}
export function pasteSettings(target, clip) {
  if (!clip.sections) {
    const { masks, ...settings } = clip;
    return { ...target, ...settings };
  }
  const result = { ...target };
  if (
    clip.sections.some(
      (n) => !["ครอบตัดและขยาย", "มาสกิ้ง", "รีทัช", "บิวตี้"].includes(n),
    )
  ) {
    delete result.appliedPreset;
    delete result.presetBase;
    delete result.presetTarget;
    delete result.presetStrength;
    delete result.presetId;
  }
  for (const name of clip.sections) {
    for (const k of (groups[name] ?? "").split(" ")) {
      if (k === "masks") continue;
      if (k === "surfaceId") delete result.surfaceStrokes;
      if (k in clip.values) result[k] = clip.values[k];
      else delete result[k];
    }
  }
  return result;
}
export function CopySheet({ a, save, close, video = false, nodeCount=0, matchCount=0 }) {
  const names = video ? videoSections : categories;
  const [selected, set] = useState(video ? names : names.slice(1, 8));
  return (
    <div className="back sheetBack" onClick={close}>
      <div
        role="dialog"
        aria-label="คัดลอกการตั้งค่า"
        className="sheet copySettings"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheetHead">
          <button className="popupClose" onClick={close} aria-label="ปิด">
            <X />
          </button>
          <h3>คัดลอกการตั้งค่า</h3>
          <button
            className="blue"
            disabled={!selected.length}
            aria-label="ยืนยันการคัดลอก"
            onClick={() => {
              const values = {};
              for (const name of selected)
                for (const k of groups[name]?.split(" ") ?? [])
                  if (a[k] !== undefined)
                    values[k] = k === "masks" ? maskRecipes(a.masks) : a[k];
              save({ sections: video ? selected.filter(name=>["แสง","สี","เอฟเฟกต์"].includes(name)) : selected, values },selected);
              close();
            }}
          >
            <Check />
          </button>
        </div>
        {video && <button className="outline full" onClick={()=>{
          const options=videoSections.slice(0,7);
          const sections=["แสง","สี","เอฟเฟกต์"];
          const values=Object.fromEntries(sections.flatMap(name=>groups[name].split(" ").filter(k=>a[k]!==undefined).map(k=>[k,a[k]])));
          save({sections,values},options);
          close();
        }}><Check size={18}/>คัดลอกชุดสีทั้งหมด</button>}
        <label>
          <input
            type="checkbox"
            checked={selected.length === names.length}
            onChange={(e) => set(e.target.checked ? names : [])}
          />
          เลือกทั้งหมด
        </label>
        {names.map((name) => (
          <label key={name}>
            <input
              type="checkbox"
              checked={selected.includes(name)}
              onChange={(e) =>
                set(
                  e.target.checked
                    ? [...selected, name]
                    : selected.filter((n) => n !== name),
                )
              }
            />
            {name}
            {video && name==="โหนดสีทั้งหมด" && <output>{nodeCount} โหนด</output>}
            {video && name==="Color Match" && <output>{matchCount} โหนด</output>}
            {name === "มาสกิ้ง" && <output>{maskRecipes(a.masks).length}</output>}
          </label>
        ))}
        {selected.includes("บิวตี้") && (
          <p>บิวตี้จะตรวจจับใหม่เมื่อวาง อาจใช้เวลานานขึ้น และจะไม่คัดลอกรอยแปรงมาสก์ผิว</p>
        )}
        {video && <p>{selected.includes("โหนดสีทั้งหมด")?"วางโหนดตามลำดับเดิม พร้อมชื่อและความเข้ม":"วางค่าที่เลือกในโหนดปัจจุบัน"} · คงช่วงตัดและกันสั่นของคลิปปลายทาง</p>}
        {!video && (
          <p>ตรวจจับมาสก์อัตโนมัติใหม่เมื่อวาง ข้ามมาสก์ที่ตรวจจับไม่ได้และส่วนที่วาดเอง</p>
        )}
      </div>
    </div>
  );
}
