import React, { useRef } from "react";
import { RotateCcw } from "lucide-react";
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const pos = (e) => {
  let b = e.currentTarget.getBoundingClientRect();
  return [
    clamp((e.clientX - b.left) / b.width),
    clamp((e.clientY - b.top) / b.height),
  ];
};
export function drag(fn) {
  return {
    onPointerDown: (e) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      fn(...pos(e), true);
    },
    onPointerMove: (e) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) fn(...pos(e), false);
    },
  };
}

export function CurvePanel({
  graph = false,
  curves,
  channel,
  C,
  change,
  confirmReset = undefined,
}) {
  const point = useRef(0);
  let pts = curves[channel],
    col = ["white", "#fa5555", "#55d986", "#538bff"][channel];
  function set(p, g = true) {
    change(
      curves.map((v, i) => (i === channel ? p : v)),
      g,
    );
  }
  if (!graph)
    return (
      <div className="curveChannels">
        {["RGB", "R", "G", "B"].map((name, i) => (
          <button
            key={name}
            aria-label={name}
            title={name}
            aria-pressed={channel === i}
            onClick={() => C(i)}
          >
            <i
              style={{ color: ["white", "#ed413e", "#50ad4c", "#578dea"][i] }}
            />
          </button>
        ))}
        <button
          aria-label="รีเซ็ตเคิร์ฟ"
          title="รีเซ็ตเคิร์ฟ"
          onClick={async () => {
            if (!confirmReset || (await confirmReset()))
              set(
                [
                  [0, 0],
                  [255, 255],
                ],
                false,
              );
          }}
        >
          <RotateCcw />
        </button>
      </div>
    );
  return (
    <>
      <svg
        className="curve"
        onDoubleClick={(e) => {
          const [x, y] = pos(e);
          const i = pts.findIndex(
            ([u, v]) => Math.hypot(u - x * 255, v - (1 - y) * 255) < 14,
          );
          if (i > 0 && i < pts.length - 1)
            set(
              pts.filter((_, j) => j !== i),
              false,
            );
        }}
        viewBox="0 0 255 255"
        {...drag((x, y, start) => {
          x = Math.round(x * 255);
          y = Math.round((1 - y) * 255);
          let p = pts.slice();
          if (start) {
            point.current = p.findIndex(
              ([u, v]) => Math.abs(u - x) < 8 || Math.hypot(u - x, v - y) < 15,
            );
            if (point.current < 0) {
              point.current = p.findIndex(([u]) => u > x);
              p.splice(point.current, 0, [x, y]);
            }
          }
          let i = point.current;
          p[i] = [
            i === 0
              ? 0
              : i === p.length - 1
                ? 255
                : Math.max(p[i - 1][0] + 1, Math.min(p[i + 1][0] - 1, x)),
            y,
          ];
          set(p);
        })}
      >
        <path d="M0 255L255 0" stroke="#ffffff60" strokeDasharray="4 4" />
        <polyline
          points={pts.map(([x, y]) => x + "," + (255 - y)).join(" ")}
          stroke="#0008"
          strokeWidth="2.2"
          fill="none"
        />
        <polyline
          points={pts.map(([x, y]) => x + "," + (255 - y)).join(" ")}
          stroke={col}
          strokeWidth="1"
          fill="none"
        />
        {pts.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={255 - y}
            r="4.5"
            fillOpacity=".88"
            fill={col}
            stroke="#333"
          />
        ))}
      </svg>
    </>
  );
}
