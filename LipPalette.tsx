import { ThumbRange } from "./MaskInput";
import React, { useState } from "react";
import { Ban, Palette } from "lucide-react";

const shades = {
  ชมพูกุหลาบ: "#b52e53",
  แดงเชอร์รี: "#be1732",
  พีช: "#ef805f",
  ส้มอิฐ: "#ae462e",
  นู้ด: "#b87768",
  เบอร์รี: "#842450",
};
export function BeautyPalette({ a, change, mode, colors }) {
  const eye = mode === "iris",
    hair = mode === "hair";
  const title = hair ? "สีผม" : eye ? "สีตา" : "สีปาก";
  const amount = mode + "Amount",
    tint = mode + "Color";
  const fallback = colors?.[0] ?? "#b52e53";
  const choices: Record<string, string> = colors
    ? Object.fromEntries(
        colors.map((c, i) => [(hair ? "ผม สี " : "ดวงตา สี ") + (i + 1), c]),
      )
    : shades;

  const active = a[amount] > 0 ? a[tint] || fallback : null;
  function update(color, group = false) {
    if (color === active) return;
    change(
      {
        [tint]: color,
        [amount]: color ? a[amount] || (eye || hair ? 70 : 50) : 0,
      },
      group,
    );
  }
  return (
    <ColorPalette
      {...{ title, choices, active, update, fallback, eye, hair }}
    />
  );
}

const frameShades = [
  "#ffffff",
  "#cccccc",
  "#888888",
  "#444444",
  "#000000",
  "#171717",
  "#433737",
  "#865e42",
  "#cfb391",
];
export function FramePalette({ frame, patch }) {
  const ratio = React.useRef(frame.ratio || -1);
  if (frame.ratio) ratio.current = frame.ratio;
  return (
    <ColorPalette
      title="สีกรอบ"
      frameMode
      choices={Object.fromEntries(frameShades.map((c) => [c, c]))}
      active={frame.ratio ? frame.color : null}
      fallback={frame.color}
      update={(color) =>
        patch(color ? { color, ratio: ratio.current } : { ratio: 0 })
      }
    />
  );
}

export function ColorPalette({
  title,
  choices,
  active,
  update,
  fallback,
  eye = false,
  hair = false,
  frameMode = false,
  allowTransparent = false,
  textMode = false,
}) {
  const [open, toggle] = useState(false);
  const [draft, set] = useState(active && active!=="transparent" ? active : fallback);
  const previous = React.useRef(active);
  function apply(color) {
    update(color);
    toggle(false);
  }
  function preview(color, group = false) {
    set(color);
    update(color, group);
  }
  function pick(color) {
    if (open) preview(color);
    else apply(color);
  }
  return (
    <>
      <div className="beautyColors" role="group" aria-label={title}>
        {!textMode && <button
          aria-label={frameMode ? "ไม่ใช้กรอบ" : "ไม่ใช้สี"}
          aria-pressed={!active}
          onClick={() => apply(undefined)}
        >
          <Ban />
        </button>}
        {allowTransparent && <button className="coClear" aria-label="โปร่งใส" aria-pressed={active==="transparent"} onClick={()=>apply("transparent")}/>}
        <button
          className={frameMode ? "customLip borderPicker" : "customLip"}
          aria-label={"เลือก" + title + "เอง"}
          aria-expanded={open}
          aria-pressed={!!active && active!=="transparent" && !Object.values(choices).includes(active)}
          onClick={() => {
            if (open) return toggle(false);
            previous.current = active;
            set(active && active!=="transparent"?active:draft);
            toggle(true);
          }}
        >
          <Palette size={19} />
        </button>
        {Object.entries<string>(choices).map(([name, color]) => (
          <button
            key={name}
            aria-label={name}
            aria-pressed={active === color}
            onPointerDown={textMode ? (e) => {
              if (e.isPrimary && e.button === 0 && color !== active) pick(color);
            } : undefined}
            onClick={() => pick(color)}
          >
            <i
              className={hair ? "hair" : eye ? "iris" : ""}
              style={{ backgroundColor: color }}
            />
          </button>
        ))}
      </div>
      {open && (
        <div className="lipPicker" data-eye={eye || undefined}>
          <div className="lipColors">
            {(frameMode
              ? [
                  "#ffe4bc",
                  "#ff918a",
                  "#c0a2ea",
                  "#85b4e6",
                  "#87d4bf",
                  "#b5ce88",
                  "#f6cf72",
                ]
              : hair
                ? [
                    "#35231d",
                    "#8a5535",
                    "#c69a63",
                    "#d8d1c9",
                    "#9a243b",
                    "#614595",
                    "#24677a",
                  ]
                : eye
                  ? [
                      "#8cbecc",
                      "#546653",
                      "#5a361e",
                      "#a47134",
                      "#65508e",
                      "#4b6375",
                      "#a2a498",
                    ]
                  : [
                      "#ff977e",
                      "#e44a6b",
                      "#db2883",
                      "#a43571",
                      "#731840",
                      "#72352a",
                      "#d38a82",
                    ]
            ).map((color) => (
              <button
                key={color}
                aria-label={color}
                style={{ backgroundColor: color }}
                aria-pressed={(hair ? draft : active) === color}
                onClick={() => pick(color)}
              />
            ))}
          </div>
          {["แดง", "เขียว", "น้ำเงิน"].map((name, i) => {
            const start = 1 + 2 * i;
            const rgb = (hex) =>
              draft.slice(0, start) + hex + draft.slice(start + 2);
            return (
              <div className="lipChannel thumbOnly" key={name}>
                {name}
                <ThumbRange
                  label={name}
                  min={0}
                  max={255}
                  step={1}
                  value={parseInt(draft.slice(start, start + 2), 16)}
                  gradient={rgb("00") + "," + rgb("ff")}
                  set={(v, group) =>
                    preview(rgb(v.toString(16).padStart(2, "0")), group)
                  }
                  reset={() =>
                    preview(
                      frameMode
                        ? previous.current || fallback
                        : eye
                          ? fallback
                          : active && active !== "transparent" ? active : fallback,
                    )
                  }
                  end={() => {}}
                />
                <output>{parseInt(draft.slice(start,start+2),16)}</output>
              </div>
            );
          })}
          <div className="row">
            <span
              style={{
                background: draft,
                width: 26,
                height: 26,
                borderRadius: "50%",
              }}
            />
            {draft}
          </div>
        </div>
      )}
    </>
  );
}
