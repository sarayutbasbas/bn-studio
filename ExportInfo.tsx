import React from "react";
export function ExportInfo({ keep, change }) {
  return (
    <div className="exportInfo">
      <div role="group" aria-label="ข้อมูลไฟล์">
        {[true, false].map((v) => (
          <button
            type="button"
            key={String(v)}
            aria-pressed={keep === v}
            onClick={() => change(v)}
          >
            {v ? "ใช้ข้อมูลเดิม" : "ใช้ข้อมูลใหม่"}
          </button>
        ))}
      </div>
    </div>
  );
}
