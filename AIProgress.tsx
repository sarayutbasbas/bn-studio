import React, { useState, useEffect } from "react";

type Kind = "detect" | "people" | "flash" | "process" | "edit";
const seconds = { detect: 2, people: 35, flash: 35, process: 3, edit: 35 };
function expected(kind: Kind) {
  try {
    return (
      Number(localStorage.getItem("studio-duration-" + kind)) || seconds[kind]
    );
  } catch {
    return seconds[kind];
  }
}
export function recordDuration(kind: Kind, start: number) {
  const elapsed = (performance.now() - start) / 1000;
  if (elapsed < 0.4 || elapsed > 150) return;
  try {
    const key="studio-duration-"+kind;
    const previous=localStorage.getItem(key);
    const estimate=previous ? 0.55*expected(kind)+0.45*elapsed : elapsed;
    localStorage.setItem(key,String(estimate));
  } catch {}
}
export function AIProgress({
  kind,
  label,
  cancel,
  stage = 0,
  measured,
  estimatedSeconds,
  notice = false,
  background,
  onProgress,
}: {
  kind: Kind;
  label: string;
  cancel?: () => void;
  stage?: number;
  measured?: number;
  estimatedSeconds?: number;
  notice?: boolean;
  background?:()=>void;
  onProgress?:(value:number)=>void;
}) {
  const [baseline] = useState(() => expected(kind));
  const duration = estimatedSeconds ?? baseline;
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(
      () => setElapsed((performance.now() - start) / 1000),
      250,
    );
    return () => clearInterval(timer);
  }, []);
  const fraction = elapsed / duration;
  const pct = measured ?? Math.max(
    stage,
    Math.min(94, Math.round(2 + 93 * (1 - Math.exp(-2 * fraction)))),
  );
  useEffect(()=>{onProgress?.(pct)},[pct,onProgress]);
  const left = Math.ceil(measured == null ? duration - elapsed : elapsed * (100 - pct) / Math.max(1,pct));
  return (
    <div className="peopleProgress" role="status">
      <div className="aiMeter">
        <svg viewBox="0 0 84 84" aria-hidden="true">
          <circle cx="42" cy="42" r="38" />
          <circle
            cx="42"
            cy="42"
            r="38"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 - pct}
          />
        </svg>
        <b>{pct}%</b>
        <progress hidden value={pct} max={100} aria-label={label} />
      </div>
      <b>{label}</b>
      <div className="aiEta">
        {pct === 100
          ? "เสร็จแล้ว"
          : pct >= 95
            ? "ใกล้เสร็จแล้ว"
            : measured != null && (!pct || !elapsed) ? "กำลังประมวลผล…" : left > 0
              ? "เหลือเวลาประมาณ " + left + " วินาที"
              : "นานกว่าที่คาด · ผ่านไป " + Math.floor(elapsed) + " วินาที"}
      </div>
      {notice && <div className="aiNotice">ยกเลิกหลังส่งภาพอาจมีค่าใช้จ่าย</div>}
      {background && <button className="flashBackground" onClick={background}>แต่งรูปอื่น</button>}
      {cancel && <button onClick={cancel}>ยกเลิก</button>}
    </div>
  );
}
