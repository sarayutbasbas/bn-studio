import React, { useRef, useState, useLayoutEffect } from "react";
import { CropStage } from "./CropStage";
import { CropTools } from "./CropTools";
import { defaults, renderer } from "./engine";
import { ThumbRange } from "./MaskInput";

export function CollageCrop({
  photo,
  initial,
  adjustments,

  done,
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [a, set] = useState({ ...defaults, ...initial });
  const [shape, setShape] = useState(false);
  const [expanding, setExpanding] = useState(false);
  const [notice, notify] = useState("");
  const locked = a.cropSource !== "free";
  const change = (patch) => {
    notify("");
    set((old) => ({ ...old, ...patch }));
  };
  const orientInStage =
    !shape &&
    !expanding &&
    !(
      a.distortion ||
      a.tiltV ||
      a.tiltH ||
      a.projection ||
      a.stretch ||
      a.scaleDelta ||
      a.shiftX ||
      a.shiftY
    );
  const draw = useRef<ReturnType<typeof renderer> | null>(null);
  useLayoutEffect(() => {
    draw.current = renderer(canvas.current!);
    return () => {
      draw.current?.dispose();
      draw.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    const recipe = { ...a, ...adjustments };
    draw.current(
      photo,
      shape
        ? recipe
        : {
            ...recipe,
            x: 50,
            y: 50,
            crop: 100,
            ratio: 0,
            angle: 0,
            expand: false,
            rotation: orientInStage ? 0 : a.rotation,
            mirror: orientInStage ? false : a.mirror,
          },
    );
  }, [
    photo,
    shape,
    orientInStage,
    adjustments,
    shape ? a : null,
    orientInStage ? 0 : a.rotation,
    orientInStage ? false : a.mirror,
    a.distortion,
    a.tiltV,
    a.tiltH,
    a.projection,
    a.stretch,
    a.scaleDelta,
    a.shiftX,
    a.shiftY,
  ]);
  function slider([key, label, min, max = 100], values, update, offset = 0) {
    const value = (values[key] ?? 0) + offset;
    return (
      <div className="slider thumbOnly" key={key}>
        <span>
          {label}
          <output>{value}</output>
        </span>
        <ThumbRange
          label={label}
          min={min}
          max={max}
          step={key === "angle" ? 0.1 : 1}
          value={value}
          gradient={undefined}
          set={(v) => update({ [key]: v - offset })}
          reset={() => update({ [key]: 0 })}
          end={() => {}}
        />
      </div>
    );
  }
  return (
    <div className="coCrop cropMode" role="dialog" aria-label="ครอป">
      <div className="coCropView">
        <canvas ref={canvas} />
        {!shape && !expanding && (
          <CropStage {...{ canvas, photo, a, change, locked, orientInStage }} />
        )}
        {notice && (
          <div className="coNotice" role="status">
            {notice}
          </div>
        )}
      </div>
      <div className="coCropTools">
        <CropTools
          {...{
            expanding,
            setExpanding,
            prepare: undefined,
            save: undefined,
            allowExpansion: false,
            a,
            change,
            locked,
            shape,
            setShape,
            slider,
            notify,
            canvas,
          }}
          proxy={photo}
          cancel={() => done(null)}
          done={() => done(a)}
        />
      </div>
    </div>
  );
}
