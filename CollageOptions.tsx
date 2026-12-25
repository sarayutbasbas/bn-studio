import React, { useState, useRef, useEffect } from "react";
import { Trash2 } from "lucide-react";
export type Timing = { start: number; end: number; loop: boolean };
export type Cuts = { lead: string; byId: Record<string, Timing> };
export function clipTiming(p, cuts: Cuts): Timing {
  const duration = p.duration || p.videoGrade?.trim?.end || 0;
  const range = cuts.byId[p.id] ?? p.videoGrade?.trim;
  const end = Math.min(duration, range?.end ?? duration);
  return {
    start: range?.start >= 0 && range.start < end ? range.start : 0,
    end,
    loop: !!range?.loop,
  };
}
const key = "studio.collage.templates.v1";
function read() {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}
export function CollageOptions({
  clips,
  cuts,
  apply,
  close,
  layout,
  restore,
  count,
  mode,
}) {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = d.current;
    el.showModal();
    return () => el.close();
  }, []);
  const [rows, setRows] = useState(read),
    [name, setName] = useState(""),
    [error, fail] = useState("");
  const [lead, choose] = useState(cuts.lead || clips[0]?.id);
  const [times, set] = useState(() => clips.map((p) => clipTiming(p, cuts)));
  function store(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setRows(next);
      fail("");
      setName("");
    } catch {
      fail("พื้นที่ไม่พอสำหรับแม่แบบ");
    }
  }
  return (
    <dialog
      onKeyDown={(e) => {
        if (e.key === "Tab") e.currentTarget.dataset.keyboard = "true";
      }}
      onPointerDown={(e) => {
        delete e.currentTarget.dataset.keyboard;
      }}
      ref={d}
      className="coOptions"
      onCancel={close}
    >
      <header>
        <button onClick={close}>{mode === "clips" ? "ยกเลิก" : "ปิด"}</button>
        <span>{mode === "clips" ? "ช่วงวิดีโอ" : "แม่แบบของฉัน"}</span>
        {mode === "clips" ? (
          <button
            disabled={times.some(
              (t, i) =>
                !(
                  t.start != null &&
                  t.start >= 0 &&
                  t.end > t.start &&
                  t.end <= clips[i].duration
                ),
            )}
            onClick={() => {
              apply({
                lead,
                byId: Object.fromEntries(clips.map((p, i) => [p.id, times[i]])),
              });
              close();
            }}
          >
            เสร็จสิ้น
          </button>
        ) : (
          <span />
        )}
      </header>
      {mode === "clips" ? (
        <>
          <small>คลิปหลักกำหนดเสียงและความยาวไฟล์ · เวลาเป็นวินาที</small>
          {clips.map((p, i) => {
            const t = times[i],
              change = (patch) =>
                set(times.map((v, k) => (i === k ? { ...v, ...patch } : v)));
            return (
              <article key={p.id}>
                <label>
                  <input
                    type="radio"
                    name="lead"
                    checked={p.id === lead}
                    onChange={() => choose(p.id)}
                  />
                  <b>{p.name}</b>
                  {p.id === lead && "หลัก"}
                </label>
                <div>
                  {["start", "end"].map((field, k) => (
                    <label key={field}>
                      {k ? "จบ" : "เริ่ม"}
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={p.duration}
                        step="any"
                        value={t[field] === null ? "" : +t[field].toFixed(3)}
                        onChange={(e) =>
                          change({
                            [field]:
                              e.target.value === ""
                                ? null
                                : e.target.valueAsNumber,
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
                <div>
                  <small>{p.duration.toFixed(2)} วิ</small>
                  {p.id !== lead && (
                    <label>
                      <input
                        type="checkbox"
                        checked={t.loop}
                        onChange={(e) => change({ loop: e.target.checked })}
                      />
                      วนซ้ำ
                    </label>
                  )}
                </div>
                {!(
                  t.start != null &&
                  t.start >= 0 &&
                  t.end > t.start &&
                  t.end <= p.duration
                ) && <small role="alert">เลือกช่วงภายในความยาวคลิป</small>}
              </article>
            );
          })}
        </>
      ) : (
        <>
          <small>เก็บเลย์เอาต์ กรอบ และพื้นหลังสำหรับ {count} ช่องในเครื่องนี้</small>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim())
                store([{ name: name.trim(), count, layout }, ...rows]);
            }}
          >
            <input
              placeholder="ชื่อแม่แบบ"
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button disabled={!name.trim()}>บันทึก</button>
          </form>
          {rows.map((r, i) => (
            <div key={i}>
              <button
                disabled={r.count !== count}
                onClick={() => {
                  restore(r.layout);
                  close();
                }}
              >
                {r.name} · {r.count} ช่อง
              </button>
              <button
                aria-label={"ลบแม่แบบ " + r.name}
                onClick={() => store(rows.filter((_, j) => i !== j))}
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
          {error && <small role="alert">{error}</small>}
        </>
      )}
    </dialog>
  );
}
