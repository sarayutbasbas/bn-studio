import React, { useLayoutEffect, useRef } from "react";
import { Sun } from "lucide-react";

export const initialLight = {
  lampX: 0.82,
  lampY: 0.28,
  lampPower: 60,
  lampSkin: 52, lampHighlights: 60, lampTexture: 35, lampTemp: 0, lampSize: 20,
  fillPower: 0, fillX: .2, fillY: .45, rimPower: 0, rimX: .86, rimY: .5,
  lampLevels: [],
  lampDistance: 45,
  lampShadow: 38,
  lampAmbient: 65,
  lampNeutralize: 55,
  lampCatch: 55,
  lampContact: 40,
  lampScatter: 35,
};

export function LightPoint({ canvas, a, change, drag }) {
  const point = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const photo = canvas.current;
    const el = point.current;
    function position() {
      const b = photo.getBoundingClientRect();
      const parent = el.parentElement.getBoundingClientRect();
      el.style.left = b.left - parent.left + "px";
      el.style.top = b.top - parent.top + "px";
      el.style.width = b.width + "px";
      el.style.height = b.height + "px";
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(photo);
    observer.observe(el.parentElement);
    return () => observer.disconnect();
  });
  const gesture = useRef<{
    id:number, x:number, y:number, left:number, top:number,
    width:number, height:number, moving:boolean
  } | null>(null);
  return (
    <div className="lightPoint" ref={point}>
      <button
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          const {width,height} = canvas.current.getBoundingClientRect();
          gesture.current = {id:e.pointerId, x:e.clientX, y:e.clientY,
            left:a.lampX, top:a.lampY, width,height,moving:false};
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          if (!g || g.id !== e.pointerId) return;
          const dx=e.clientX-g.x, dy=e.clientY-g.y;
          if (!g.moving) {
            if (Math.hypot(dx,dy)<3) return;
            g.moving=true;
            drag(true);
          }
          const clamp=(v:number)=>Math.max(0,Math.min(1,v));
          change({lampX:clamp(g.left+dx/g.width),lampY:clamp(g.top+dy/g.height)},true);
        }}
        onLostPointerCapture={(e) => {
          if (gesture.current?.id !== e.pointerId) return;
          if (gesture.current.moving) drag(false);
          gesture.current=null;
        }}
        aria-label="ตำแหน่งไฟ"
        style={{ left: a.lampX * 100 + "%", top: a.lampY * 100 + "%" }}
        onKeyDown={(e) => {
          const dx =
            Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
          const dy =
            Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
          if (!dx && !dy) return;
          e.preventDefault();
          change({
            lampX: Math.max(0, Math.min(1, a.lampX + dx * 0.03)),
            lampY: Math.max(0, Math.min(1, a.lampY + dy * 0.03)),
          });
        }}
      >
        <Sun />
      </button>
    </div>
  );
}
