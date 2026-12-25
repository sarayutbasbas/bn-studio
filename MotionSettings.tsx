import { useState } from "react";
import { advancedDefaults } from "./stabilization/settings.js";

export type MotionOptions = typeof advancedDefaults;
export function MotionSettings({
  initial,
  profile,
  apply,
  cancel,
}: {
  initial: MotionOptions;
  profile: number;
  apply: (profile: number, options: MotionOptions) => void;
  cancel: () => void;
}) {
  const [mode, setMode] = useState(profile);
  const [values, update] = useState(initial);
  function toggle(
    key: "move" | "rotate" | "rolling" | "subjectLock" | "fill",
    label: string,
  ) {
    return (
      <label>
        {label}
        <input
          type="checkbox"
          role="switch"
          checked={values[key]}
          onChange={() => update({ ...values, [key]: !values[key] })}
        />
      </label>
    );
  }
  function select(
    key: "zoom" | "limit" | "readout",
    label: string,
    choices: [number, string][],
  ) {
    return (
      <label>
        {label}
        <select
          value={values[key]}
          onChange={(e) => update({ ...values, [key]: Number(e.target.value) })}
        >
          {choices.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <>
      <div className="veTitle title">
        <b>กันสั่น · ขั้นสูง</b>
        <button className="outline" onClick={cancel}>
          ยกเลิก
        </button>
        <button
          className="outline finishSecondary"
          onClick={() => apply(mode, values)}
        >
          ใช้ค่า
        </button>
      </div>
      <div className="veVideoTools motionSettings">
        <label>
          โปรไฟล์
          <select
            value={mode}
            onChange={(e) => setMode(Number(e.target.value))}
          >
            <option value="4">Smooth</option>
            <option value="0">มาตรฐาน</option>
            <option value="1">Vibration</option>
            <option value="2">Cinematic</option>
            <option value="3">กำหนดเอง</option>
          </select>
        </label>
        {mode === 3 && (
          <label className="motionRadius">
            ช่วงเฉลี่ย · {values.radius.toFixed(2)} วินาที
            <input
              type="range"
              min=".05"
              max="4"
              step=".05"
              value={values.radius}
              onDoubleClick={() =>
                update({ ...values, radius: advancedDefaults.radius })
              }
              onChange={(e) =>
                update({ ...values, radius: Number(e.target.value) })
              }
            />
          </label>
        )}
        {toggle("move", "ชดเชยตำแหน่ง")}
        {values.move && toggle("subjectLock", "ล็อกจุดกลางภาพสำหรับช็อตนิ่ง")}
        {toggle("rotate", "ชดเชยการหมุน")}
        {toggle("rolling", "แก้ Rolling Shutter")}
        {values.rolling &&
          select(
            "readout",
            "เวลาอ่านเซนเซอร์",
            [8, 12, 16, 24, 32].map((n) => [n, n + " ms"]),
          )}
        {select("zoom", "ซูมขั้นต่ำที่แรงเต็ม", [
          [100, "อัตโนมัติ"],
          [125, "1.25×"],
          [150, "1.5×"],
          [175, "1.75×"],
          [200, "2×"],
          [250, "2.5×"],
          [300, "3×"],
        ])}
        {select("limit", "Overshoot", [
          [0, "ไม่เกินขอบ"],
          [1, "จำกัด"],
          [2, "เน้นนิ่ง · สูงสุด 4×"],
        ])}
        {toggle("fill", "เติมขอบภาพอัตโนมัติ")}
        <button
          className="outline"
          onClick={() => {
            setMode(profile);
            update(advancedDefaults);
          }}
        >
          คืนค่าขั้นสูง
        </button>
      </div>
    </>
  );
}
