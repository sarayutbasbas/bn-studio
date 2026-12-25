import { Pipette } from "lucide-react";
import React from "react";
export function ColorActions({ mono, toggle, grade, mix, hsl = undefined }) {
  return (
    <div className="colorActions">
      <button
        className="monoSwitch"
        aria-pressed={!!mono}
        onClick={() => {
          toggle();
        }}
      >
        <i />
        ขาวดำ
      </button>
      {hsl && (
        <button
          className="outline hslOpen"
          aria-label="เลือกสี HSL"
          onClick={hsl}
        >
          <Pipette size={17} />
        </button>
      )}
      <button className="outline" onClick={grade}>
        <svg
          viewBox="0 0 20 20"
          stroke="currentColor"
          strokeWidth="2.5"
          fill="none"
        >
          <circle cx="10" cy="5" r="3" />
          <circle cx="5" cy="14" r="3" />
          <circle cx="15" cy="14" r="3" />
        </svg>
        การเกลี่ย
      </button>
      <button className="outline" onClick={mix}>
        <span className="rain" />
        มิกซ์สี
      </button>
    </div>
  );
}
