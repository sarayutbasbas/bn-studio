import React from "react";
export const hues = [
  "#ef4343",
  "#fa903d",
  "#ffdc40",
  "#56c554",
  "#44daca",
  "#4990ff",
  "#933df8",
  "#f649dd",
];
const bands = ["แดง", "ส้ม", "เหลือง", "เขียว", "ฟ้า", "น้ำเงิน", "ม่วง", "ชมพู"];
export const zoneNames = ["เงา", "โทนกลาง", "ไฮไลต์", "ทั้งหมด"];

export function MixerRow({ mix, select }) {
  return (
    <div className="row veMixer">
      {hues.map((c, i) => (
        <button
          key={c}
          className="swatch"
          aria-label={bands[i]}
          aria-pressed={mix === i}
          style={{ borderColor: c, background: mix === i ? c : "" }}
          onClick={() => select(i)}
        >
          {mix === i ? "•" : ""}
        </button>
      ))}
    </div>
  );
}
export function ZoneBar({ a, zone, select }) {
  return (
    <div className="zoneBar">
      {zoneNames.map((n, i) => (
        <button
          key={n}
          title={n}
          aria-label={n}
          aria-pressed={zone === i}
          data-edited={[0, 1, 2].some((j) => !!a["grade" + (i * 3 + j)])}
          onClick={() => select(i)}
        >
          <i
            style={{
              background: [
                "#17181a",
                "#85868a",
                "#eeeeef",
                "linear-gradient(120deg,#111,#fff)",
              ][i],
            }}
          />
        </button>
      ))}
    </div>
  );
}
export function WheelMarker({ h, s, turning }) {
  const r = (h * Math.PI) / 180;
  return (
    <>
      {" "}
      {turning && (
        <div
          className="wheelRay"
          style={{
            transform: "rotate(" + -h + "deg)",
            color: "hsl(" + h + " 95% 62%)",
          }}
        />
      )}
      <i
        style={{
          backgroundColor: "hsl(" + h + " " + s + "% " + (100 - s * 0.5) + "%)",
          left: 50 + (Math.cos(r) * s) / 2 + "%",
          top: 50 - (Math.sin(r) * s) / 2 + "%",
        }}
      />
    </>
  );
}
