import {ValueEditor} from "./EditorUX";
import { MaskBrushControls } from "./MaskBrushControls";
import React, { useRef } from "react";
import { Ban, Crosshair } from "lucide-react";
import { bounds } from "./geometry";
import { ThumbRange } from "./MaskInput";

import { PresetPreview } from "./PresetPreview";
const filters = ["ไม่เบลอ", "Cinematic", "ภาพไหว", "ซูม", "หมุน", "ฟุ้งนุ่ม"].map(
  (name, blurFilter) => ({
    name,
    settings: {
      blurFilter,
      blurPower: blurFilter ? 65 : 0,
      blurAngle: blurFilter === 2 ? 35 : 0,
    },
  }),
);
const shapes = ["วงกลม", "ฟองอากาศ", "5 เบลด", "แหวน", "รูปไข่", "ตาแมว"];
export function autoFocus(d) {
  const { alpha, w, h, subject: s } = d;
  const samples = [];
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      if (
        s
          ? s.alpha[
              Math.floor((y * s.h) / h) * s.w + Math.floor((x * s.w) / w)
            ] > 150
          : Math.hypot(x / w - 0.5, y / h - 0.5) < 0.14
      )
        samples.push(alpha[y * w + x]);
    }
  samples.sort((a, b) => a - b);
  const mid = Math.round(
    ((samples[Math.floor(samples.length / 2)] ??
      alpha[Math.floor(h / 2) * w + Math.floor(w / 2)]) *
      100) /
      255,
  );
  return {
    lensNear: Math.max(0, mid - 13),
    lensFar: Math.min(100, mid + 13),
    lensManual: 0,
  };
}
export function LensPanel({
  adjust,
  photo,
  fallback,
  a,
  edit,
  focus,
  setFocus,
  mask,
}) {
  const [edge,setEdge]=React.useState<"near"|"far"|null>(null)
  const resetDepth=()=>edit(d?autoFocus(d):{lensNear:0,lensFar:28,lensManual:0},false)
  const amount = adjust ? a.blur : a.blurPower;
  const strength = adjust ? "blur" : "blurPower";
  const d = a.lensDepth;
  const near = a.lensNear ?? 0,
    far = a.lensFar ?? 28;
  const drag = useRef(null);
  const sliders = <>
          {(adjust || !!a.blurFilter) && (
          <div className="slider thumbOnly">
            <span>
              ปริมาณความเบลอ<output>{amount}</output>
            </span>
            <ThumbRange
              label="ปริมาณความเบลอ"
              min={0}
              max={100}
              step={1}
              gradient=""
              value={amount}
              set={(blur, g) => edit({ [strength]: blur }, g)}
              reset={() => amount && edit({ [strength]: 0 })}
              end={() => {}}
            />
          </div>
          )}
          {!adjust && (a.blurFilter === 1 || a.blurFilter === 2) && (
            <div className="slider thumbOnly">
              <span>
                ทิศทาง<output>{a.blurAngle || 0}°</output>
              </span>
              <ThumbRange
                label="ทิศทาง"
                min={-180}
                max={180}
                step={1}
                gradient=""
                value={a.blurAngle || 0}
                set={(blurAngle, g) => edit({ blurAngle }, g)}
                reset={() => edit({ blurAngle: 0 })}
                end={() => {}}
              />
            </div>
          )}
  </>;
  return (
    <div className="lensPanel">
      {focus && mask.editing ? (
        <MaskBrushControls mask={mask}/>
      ) : focus ? (
        <>
          <div className="lensLine">
            <span className="lensHeading">ช่วงโฟกัส</span>
            <span>
              <button aria-label="พิมพ์ค่าระยะใกล้" onClick={()=>setEdge("near")}>{near}</button> – <button aria-label="พิมพ์ค่าระยะไกล" onClick={()=>setEdge("far")}>{far}</button>
              {edge&&<ValueEditor label={edge==="near"?"ระยะใกล้":"ระยะไกล"} min={edge==="near"?0:near+1} max={edge==="near"?far-1:100} step={1} value={edge==="near"?near:far} set={v=>edit({lensManual:1,[edge==="near"?"lensNear":"lensFar"]:v},false)} reset={resetDepth} end={()=>{}} close={()=>setEdge(null)}/>}
            </span>
          </div>
          <div
            className="depthRange" onDoubleClick={resetDepth}
            onPointerDown={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              const x = ((e.clientX - b.left) * 100) / b.width;
              drag.current = {
                x,
                near,
                far,
                width: b.width,
                handle:
                  Math.abs(x - near) < 5
                    ? "near"
                    : Math.abs(x - far) < 5
                      ? "far"
                      : x > near && x < far
                        ? "both"
                        : x < near
                          ? "near"
                          : "far",
              };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const g = drag.current;
              if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const dx = Math.round(
                ((e.clientX - e.currentTarget.getBoundingClientRect().left) *
                  100) /
                  g.width -
                  g.x,
              );
              const left = Math.max(
                0,
                Math.min(100 - g.far + g.near, g.near + dx),
              );
              edit(
                {
                  lensManual: 1,
                  lensNear:
                    g.handle === "both"
                      ? left
                      : g.handle === "near"
                        ? Math.max(0, Math.min(g.far - 1, g.near + dx))
                        : g.near,
                  lensFar:
                    g.handle === "both"
                      ? left + g.far - g.near
                      : g.handle === "far"
                        ? Math.min(100, Math.max(g.near + 1, g.far + dx))
                        : g.far,
                },
                true,
              );
            }}
          >
            <div style={{ left: near + "%", width: far - near + "%" }}>
              <i />
            </div>
          </div>
          <div className="lensLine">
            <span>ใกล้</span>
            <span>ไกล</span>
          </div>
        </>
      ) : (
        <>
          {!adjust && sliders}
          <div className="beautyBar lensChoices">
            {adjust ? (
            <div className="lensLine">
              <div className="bokehList">
                <button aria-label="ไม่เบลอ" aria-pressed={!amount}
                  onClick={() => amount && edit({blur:0})}>
                  <span className="noBokeh"><Ban /></span>ไม่เบลอ
                </button>
                {shapes.map((name, i) => (
                  <button
                    key={name}
                    aria-pressed={!!amount && (a.lensShape || 0) === i}
                    onClick={() => edit({ lensShape: i, blur: amount || 20 })}
                  >
                    <i className={"bokeh b" + i} />
                    {name}
                  </button>
                ))}
              </div>
              <button
                className="lensFocus"
                disabled={!amount || !d}
                onClick={() =>
                  setFocus(true)
                }
              >
                <Crosshair />
                โฟกัส
              </button>
            </div>
          ) : (
            <div className="surfaceRow blurFilters" role="group" aria-label="ฟิลเตอร์เบลอ">
              <button aria-label={filters[0].name} aria-pressed={!amount}
                onClick={() => { if (amount) edit(filters[0].settings); }}>
                <Ban />
              </button>
              <div className="surfaceStrip">
                {filters.slice(1).map(({name, settings}) => (
                  <button key={name} aria-label={name}
                    aria-pressed={!!amount && a.blurFilter === settings.blurFilter}
                    onClick={e => {
                      if (amount && a.blurFilter === settings.blurFilter) return;
                      edit({...settings, blurPower: amount || 45});
                      e.currentTarget.scrollIntoView({block:"nearest", inline:"nearest"});
                    }}>
                    <PresetPreview photo={photo} fallback={fallback} settings={settings} local={{}} />
                    <span>{name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          </div>
          {adjust && sliders}
        </>
      )}
    </div>
  );
}
export function FocusPoint({ canvas, img, a, edit }) {
  function aim(e) {
    const b = canvas.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)),
      y = Math.max(0, Math.min(1, (e.clientY - b.top) / b.height));
    const { matrix, w, h } = bounds(a, img);
    const p = matrix.inverse().transformPoint({ x: x * w, y: y * h });
    const d = a.lensDepth;
    const col = Math.max(
      0,
      Math.min(d.w - 1, Math.floor((p.x * d.w) / img.width)),
    );
    const row = Math.max(
      0,
      Math.min(d.h - 1, Math.floor((p.y * d.h) / img.height)),
    );
    const gap = a.lensFar - a.lensNear;
    const start = Math.max(
      0,
      Math.min(
        100 - gap,
        Math.round((d.alpha[row * d.w + col] * 100) / 255 - gap / 2),
      ),
    );
    edit(
      {
        lensX: x,
        lensY: y,
        lensNear: start,
        lensFar: start + gap,
        lensManual: 1,
      },
      true,
    );
  }
  const b = canvas.current.getBoundingClientRect();
  return (
    <div
      className="lensAim"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        aim(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) aim(e);
      }}
    >
      <i
        style={{
          position: "fixed",
          left: b.left + (a.lensX ?? 0.5) * b.width,
          top: b.top + (a.lensY ?? 0.5) * b.height,
        }}
      />
    </div>
  );
}
