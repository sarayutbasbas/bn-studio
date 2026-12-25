import { ExpandCrop } from "./ExpandCrop";
import { createPortal } from "react-dom";
import { alignPhoto, shapeDefaults } from "./cropShape";
import {
  Scan, RectangleVertical, RectangleHorizontal,
  Grid3X3,
  ImagePlus,
  Columns2,
  Rows2,
  Spline,
} from "lucide-react";
import { dismissSheet } from "./Sheets";

import React, { useState } from "react";
import {
  Lock,
  LockOpen,
  RotateCcw,
  RotateCw,
  FlipHorizontal, FlipVertical,
  Camera,
  Check,
  X,
  Music2,
  Image,
  Ratio,
} from "lucide-react";
const instagram = [
  ["สี่เหลี่ยมจัตุรัส", 1, "1:1"],
  ["สตอรี่", 9 / 16, "9:16"],
  ["ภาพเหมือน", 0.8, "4:5"],
  ["ภาพวิว", 1.91, "1.91:1"],
  ["ภาพโปรไฟล์", 1, "1:1"],
  ["แนวตั้ง", 0.75, "3:4"],
];
const standard = [
  "1:1",
  "1:2",
  "2:3",
  "3:4",
  "4:5",
  "5:7",
  "8.5:11",
  "9:16",
  "10:16",
];
export function CropTools({
  expanding,setExpanding,prepare,save,allowExpansion=true,
  a,
  change,
  locked,
  cancel,
  done,
  shape,
  setShape,
  slider,
  notify,
  canvas,
  proxy,
}) {
  const [menu, M] = useState("");
  const [guide, setGuide] = useState(false);
  const [line, setLine] = useState<number[]>([]);
  const original = proxy ? proxy.width / proxy.height : 1;
  const ratio = a.ratio || (a.rotation % 180 ? 1 / original : original);
  const [squareWide, setWide] = useState(original > 1);
  const wide = ratio === 1 ? squareWide : ratio > 1;
  const ratios = standard.map((n) => {
    const label = wide ? n.split(":").reverse().join(":") : n;
    const [w, h] = label.split(":").map(Number);
    return [label, w / h, ""];
  });
  function swap() {
    setWide(!wide);
    const next = 1 / ratio;
    change({
      ratio: next,
      cropSource: locked ? "ratio" : "free",
      cropLabel:
        ratios
          .find(([, r]) => Math.abs(Number(r) - ratio) < 0.001)?.[0]
          .toString()
          .split(":")
          .reverse()
          .join(":") || "",
      x: 50,
      y: 50,
    });
  }
  const tools = [
    ["อัตโนมัติ", ImagePlus],
    ["ระดับ", Rows2],
    ["แนวตั้ง", Columns2],
    ["เต็ม", Grid3X3],
    ["แนวเส้น", Spline],
  ] as const;
  const options = [
    ["หมุนซ้าย", RotateCcw, () => change({ rotation: (a.rotation + 270) % 360 })],
    ["หมุนขวา", RotateCw, () => change({ rotation: (a.rotation + 90) % 360 })],
    ["พลิกแนวนอน", FlipHorizontal, () => change({ mirror: !a.mirror })],
  ] as const;
  const anchor = React.useRef<HTMLButtonElement | null>(null);
  const popover = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (!menu) return;
    const position = () => {
      const el = popover.current!,
        button = anchor.current!;
      const b = button.getBoundingClientRect();
      const mid = b.left + b.width / 2;
      const left = Math.max(
        8,
        Math.min(
          window.innerWidth - el.offsetWidth - 8,
          mid - el.offsetWidth / 2,
        ),
      );
      const above = b.top >= window.innerHeight - b.bottom;
      el.style.left = left + "px";
      el.style.maxHeight =
        Math.max(60, (above ? b.top : window.innerHeight - b.bottom) - 24) +
        "px";
      el.style.top =
        (above ? b.top - el.offsetHeight - 10 : b.bottom + 10) + "px";
      el.style.setProperty("--arrow", mid - left + "px");
      el.dataset.side = above ? "above" : "below";
    };
    position();
    window.addEventListener("resize", position);
    return () => window.removeEventListener("resize", position);
  }, [menu]);
  function freeCrop() {
    if (locked) change({ cropSource: "free", cropLabel: "" });
  }
  function choose(ratio, cropSource = menu, cropLabel = "") {
    change({ ratio, cropSource, cropLabel, crop: 100, x: 50, y: 50 });
  }
  return (
    <>
      <div className="row cropActions" hidden={shape}>
        <button aria-label="สลับแนวตั้งและแนวนอน" onClick={swap}>
          {wide ? <RectangleHorizontal /> : <RectangleVertical />}
        </button>
        <button
          aria-label="ล็อกสัดส่วน"
          aria-pressed={locked}
          onClick={() => locked ? freeCrop() : change({cropSource:a.ratio ? "ratio" : ""})}
        >
          {locked ? <Lock /> : <LockOpen />}
        </button>
        {expanding && proxy && <ExpandCrop {...{a,canvas,locked,change,notify,prepare,save}} photo={proxy}/>}
        <div className="cropTurns">
        {options.map(([label, Icon, run]) => (
          <button key={label} aria-label={label} title={label} onClick={run}
            aria-pressed={label === "พลิกแนวนอน" ? !!a.mirror : undefined}>
            <Icon />
          </button>
        ))}
        <button aria-label="พลิกแนวตั้ง" title="พลิกแนวตั้ง" onClick={()=>change({rotation:(a.rotation+180)%360,mirror:!a.mirror})}><FlipVertical/></button>
      </div></div>
      <div className="shapeTabs">
        {["ลักษณะ", "รูปร่าง"].map((name, i) => (
          <button
            key={name}
            aria-pressed={+shape === i}
            className={+shape === i ? "active" : ""}
            onClick={() => {
              setGuide(false);
              if(i)setExpanding(false);
              setShape(!!i);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="cropBody" key={+shape}>
        {shape ? (
          <>
            <div className="upright">
              {tools.map(([name, Icon]) => (
                <button
                  key={name}
                  aria-pressed={name === "แนวเส้น" && guide}
                  onClick={() => {
                    if (name === "แนวเส้น") {
                      setGuide(!guide);
                      setLine([]);
                      return;
                    }
                    setGuide(false);
                    const adjustment = alignPhoto(proxy, a, name);
                    if (
                      Object.entries(adjustment).every(
                        ([key, value]) => (a[key] ?? 0) === value,
                      )
                    ) {
                      notify("ไม่พบแนวที่ต้องแก้เพิ่ม ลองใช้แนวเส้นหรือปรับเอง");
                      return;
                    }
                    change(adjustment);
                    notify(
                      name +
                        " · หมุน " +
                        adjustment.angle +
                        "° · แนวตั้ง " +
                        adjustment.tiltV +
                        " · แนวนอน " +
                        adjustment.tiltH,
                    );
                  }}
                >
                  <Icon />
                  <span>{name}</span>
                </button>
              ))}
            </div>
            {guide &&
              createPortal(
                <svg
                  className="lineGuide"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const b = e.currentTarget.getBoundingClientRect();
                    setLine([e.clientX - b.left, e.clientY - b.top]);
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const b = e.currentTarget.getBoundingClientRect();
                    setLine([
                      ...line.slice(0, 2),
                      e.clientX - b.left,
                      e.clientY - b.top,
                    ]);
                  }}
                  onPointerUp={(e) => {
                    const b = e.currentTarget.getBoundingClientRect();
                    const dx = e.clientX - b.left - line[0],
                      dy = e.clientY - b.top - line[1];
                    if (Math.hypot(dx, dy) < 12) return;
                    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
                    change({
                      angle: Math.max(
                        -45,
                        Math.min(
                          45,
                          Math.round(
                            ((a.angle || 0) -
                              angle +
                              90 * Math.round(angle / 90)) *
                              10,
                          ) / 10,
                        ),
                      ),
                    });
                    setGuide(false);
                  }}
                >
                  <text x="50%" y="28" textAnchor="middle" fill="white">
                    ลากตามเส้นที่ต้องการปรับให้ตรง
                  </text>
                  {line.length === 4 && (
                    <line
                      x1={line[0]}
                      y1={line[1]}
                      x2={line[2]}
                      y2={line[3]}
                      stroke="white"
                      strokeWidth="2"
                    />
                  )}
                </svg>,
                canvas.current.parentElement,
              )}
            <div className="cropShapeSliders">
            {[
              ["distortion", "การบิดเบี้ยว", -100],
              ["projection", "การฉายภาพ", 0],
              ["tiltV", "แนวตั้ง", -100],
              ["tiltH", "แนวนอน", -100],
              ["angle", "หมุน", -45, 45],
              ["stretch", "ลักษณะ", -100],
              ["scaleDelta", "สเกล", 50, 150],
              ["shiftX", "ออฟเซ็ต X", -100],
              ["shiftY", "ออฟเซ็ต Y", -100],
            ].map((spec) =>
              slider(spec, a, change, spec[0] === "scaleDelta" ? 100 : 0),
            )}
            </div>
          </>
        ) : (
          <div className="cropButtons">
            {allowExpansion && <button role="switch" aria-label="ขยาย" aria-checked={expanding}
              onClick={()=>setExpanding(!expanding)}>
              <i className="extentSwitch"/><span>{a.expansion?"ขยายแล้ว":"ขยาย"}</span>
            </button>}
            <button
              data-edited={locked && !a.ratio}
              title="ต้นฉบับ"
              aria-label="ต้นฉบับ"
              onClick={() => {
                            change({
                  ...shapeDefaults,
                  ratio: 0,
                  freeAngle: false,
                  cropSource: "",
                  cropLabel: "",
                  x: 50,
                  y: 50,
                  crop: 100,
                  angle: 0,
                  expand: false,
                  rotation: 0,
                  mirror: false,
                  distortion: 0,
                });
              }}
            >
              <Image />
              <span>ต้นฉบับ</span>
            </button>
            <button
              title="อิสระ"
              aria-label="อิสระ"
              aria-pressed={!locked}
              data-edited={!locked}
              onClick={freeCrop}
            >
              <Scan />
              <span>อิสระ</span>
            </button>
            <button
              title="อัตราส่วน"
              aria-label="อัตราส่วน"
              data-edited={
                !!a.ratio && (!a.cropSource || a.cropSource === "ratio")
              }
              onClick={(e) => {
                anchor.current = e.currentTarget;
                M("ratio");
              }}
            >
              <Ratio />
              <span>อัตราส่วน</span>
            </button>
            <button
              title="Instagram"
              aria-label="Instagram"
              data-edited={a.cropSource === "ig"}
              onClick={(e) => {
                anchor.current = e.currentTarget;
                M("ig");
              }}
            >
              <Camera />
              <span>Instagram</span>
            </button>
            <button
              title="TikTok"
              aria-label="TikTok"
              data-edited={a.cropSource === "tiktok"}
              onClick={() => choose(9 / 16, "tiktok")}
            >
              <Music2 />
              <span>TikTok</span>
            </button>
          </div>
        )}
      </div>
      <div className="row cropEnd">
        <button aria-label="ยกเลิกการครอป" onClick={cancel}>
          <X />
        </button>
        {expanding ? <span className="expandWarning">{a.aiFlash ? "ขยายแล้วแฟลชจะหาย · AI มีค่าใช้จ่าย" : "สร้างด้วย OpenAI · อาจมีค่าใช้จ่าย"}</span> : allowExpansion?"ครอปตัดและขยาย":"ครอปตัด"}
        <button aria-label="ใช้การครอป" disabled={expanding} onClick={done}>
          <Check />
        </button>
      </div>
      {menu && (
        <div
          key={menu}
          className="back cropMenu"
          onClick={() => dismissSheet(".cropMenu > div", () => M(""))}
        >
          <div
            ref={popover}
            role="dialog"
            aria-label={menu === "ig" ? "สัดส่วน Instagram" : "สัดส่วนภาพ"}
          >
            {(menu === "ig" ? instagram : ratios).map(
                  ([label, r, n]: any) => (
                    <button key={label} onClick={() => choose(r, menu, label)}>
                      <Check
                        style={{
                          visibility:
                            a.ratio === r &&
                            (a.cropLabel
                              ? a.cropLabel === label
                              : label !== "ภาพโปรไฟล์") &&
                            (!a.cropSource || a.cropSource === menu)
                              ? "visible"
                              : "hidden",
                        }}
                      />
                      <i
                        style={{ aspectRatio: r, height: Math.min(20, 22 / r) }}
                      />
                      {label.replace(":", " × ")}
                    </button>
                  ),
                )}
          </div>
        </div>
      )}
    </>
  );
}
