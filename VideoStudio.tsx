import { filmDefaults } from "./filmSettings";
import { downloadCube } from "./Cube";
import { renderNodes } from "./gradeStack";
import React, { useRef, useEffect } from "react";
import { ThumbRange } from "./MaskInput";
import { neutral, atTime, type VideoKey } from "./videoKeys";
export function Range({ label, value, min, max, step = 1, change, reset = 0 }) {
  return (
    <div className="slider thumbOnly">
      <span>
        {label}
        <output>{Number(value.toFixed(2))}</output>
      </span>
      <ThumbRange
        label={label}
        gradient={undefined}
        min={min}
        max={max}
        step={step}
        value={value}
        set={change}
        reset={() => change(reset)}
        end={() => {}}
      />
    </div>
  );
}

const controls = [
  ["zoom", "ซูม %", 100, 400],
  ["x", "ตำแหน่งแนวนอน", -100, 100],
  ["y", "ตำแหน่งแนวตั้ง", -100, 100],
  ["exposure", "การรับแสง", -5, 5, 0.05],
  ["temp", "อุณหภูมิ", -100, 100],
  ["sat", "ความอิ่มตัวของสี", -100, 100],
] as const;
export function Keys({ g, set, time, video }) {
  const keys: VideoKey[] = g.keys ?? [];
  const find = (t: number) => keys.find((k) => Math.abs(k.time - t) < 0.001);
  const here = find(time),
    frame = here ?? atTime(keys, time);
  function edit(change) {
    const v = video.current;
    v.pause();
    const t = v.seeking ? time : v.currentTime,
      hit = find(t);
    const next = { ...atTime(keys, t), time: hit?.time ?? t, ...change };
    set((old) => ({
      ...old,
      keys: [
        ...(old.keys ?? []).filter((k) => Math.abs(k.time - t) >= 0.001),
        next,
      ].sort((a, b) => a.time - b.time),
    }));
  }
  return (
    <>
      {controls.map(([key, label, min, max, step]) => (
        <Range
          key={key}
          label={label}
          value={frame[key]}
          min={min}
          max={max}
          step={step}
          reset={neutral[key]}
          change={(n) => edit({ [key]: n })}
        />
      ))}
    </>
  );
}

export function LutPanel({ g, set, luts, importCube, message }) {
  const input = useRef<HTMLInputElement>(null);
  function apply(cube) {
    set((old) => ({ ...old, cube, lutName: cube?.name, lutAmount: 100 }));
  }
  return (
    <>
      <div className="studioRow">
        <input
          hidden
          type="file"
          accept=".cube"
          ref={input}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file)
              try {
                apply(await importCube(file));
              } catch (err) {
                message(err.message);
              }
          }}
        />
        <button onClick={() => input.current.click()}>นำเข้า .cube</button>
        <button
          onClick={() => {
            try {
              exportGradeCube(g);
            } catch (error) {
              message(error.message);
            }
          }}
        >
          ส่งออก .cube
        </button>
        <select
          aria-label="เลือก LUT"
          value={g.lutName ?? ""}
          onChange={(e) => apply(luts.find((l) => l.name === e.target.value))}
        >
          <option value="">ไม่ใช้ LUT</option>
          {luts.map((l) => (
            <option key={l.name}>{l.name}</option>
          ))}
        </select>
      </div>
      {g.cube && (
        <Range
          label="ความเข้ม LUT"
          value={g.lutAmount ?? 100}
          min={0}
          max={100}
          reset={100}
          change={(lutAmount) => set((old) => ({ ...old, lutAmount }))}
        />
      )}
    </>
  );
}

export const scopes = ["Histogram", "Waveform", "Vectorscope"];
export function Scope({ mode, video, canvas, stableView }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const out = ref.current.getContext("2d"),
      sample = document.createElement("canvas");
    sample.width = 192;
    sample.height = 108;
    const ctx = sample.getContext("2d", { willReadFrequently: true });
    const bins = new Uint32Array(768);
    function paint() {
      const v = video.current;
      if (document.hidden || !v || v.readyState < 2) return;
      const src =
        v.style.opacity === "1"
          ? v
          : stableView.current.hidden
            ? canvas.current
            : stableView.current.firstChild;
      if (!src || (!src.width && src !== v)) return;
      ctx.drawImage(src, 0, 0, 192, 108);
      const d = ctx.getImageData(0, 0, 192, 108).data;
      out.clearRect(0, 0, 256, 144);
      out.strokeStyle = "#ffffff50";
      out.beginPath();
      if (mode === 2) {
        out.arc(128, 72, 70, 0, Math.PI * 2);
        out.moveTo(128, 0);
        out.lineTo(128, 144);
      }
      for (let y = mode === 2 ? 72 : 1; y < 144; y += mode === 2 ? 144 : 35.5) {
        out.moveTo(0, y);
        out.lineTo(256, y);
      }
      out.stroke();
      bins.fill(0);
      out.fillStyle = "#80ffe147";
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i],
          g = d[i + 1],
          b = d[i + 2];
        if (!mode) {
          bins[r]++;
          bins[256 + g]++;
          bins[512 + b]++;
          continue;
        }
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (mode === 1)
          out.fillRect(
            Math.floor((((i / 4) % 192) * 256) / 192),
            Math.round(143 - (y * 142) / 255),
            1,
            1,
          );
        else
          out.fillRect(
            Math.round(128 + (b - y) * 0.294),
            Math.round(72 - (r - y) * 0.346),
            1,
            1,
          );
      }
      if (!mode) {
        const max = Math.log1p(Math.max(...bins));
        ["#ff6969", "#76ed96", "#69afff"].forEach((color, c) => {
          out.beginPath();
          out.strokeStyle = color;
          for (let x = 0; x < 256; x++)
            out.lineTo(x, 143 - (141 * Math.log1p(bins[x + c * 256])) / max);
          out.stroke();
        });
      }
    }
    paint();
    const id = setInterval(paint, 160);
    return () => clearInterval(id);
  }, [mode]);
  return (
    <canvas
      className="studioScope"
      aria-label={scopes[mode]}
      width={256}
      height={144}
      ref={ref}
    />
  );
}

export function exportGradeCube(g: import("./videoGrade").Grade) {
  const nodes = renderNodes(g);
  if (!nodes.length || g.cube) nodes.push({ global: {} });
  const grades = nodes.map((node) => ({
    ...filmDefaults,
    ...node.global,
    proCurves: Object.keys(node.global).some(
      (k) => k.startsWith("proK") && node.global[k],
    ),
    curves: node.curves,
  }));
  if (g.cube) Object.assign(grades.at(-1), { intensity: g.lutAmount ?? 100 });
  downloadCube("StudioBN-video", grades[0], g.cube, grades);
}
