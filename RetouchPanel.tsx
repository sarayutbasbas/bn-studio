import React from "react";
import { Eraser, Bandage, Stamp, ChevronLeft, ChevronRight } from "lucide-react";

export const modes = [
  { id: "heal", label: "แก้ไข", Icon: Bandage },
  { id: "remove", label: "นำออก", Icon: Eraser },
  { id: "clone", label: "ทำสำเนา", Icon: Stamp },
];

export function RetouchPanel({mode, radius, setRadius, slider, spots, index, selectSpot, patch}) {
  const item = spots[index];
  const indices = spots.flatMap((spot,i) => spot.mode === mode ? [i] : []);
  const page = indices.indexOf(index);
  return (
    <div className="retouchControls">
      {slider(["radius", "ขนาด", 1, 100], {radius}, (p, group) => setRadius(p.radius, group))}
      {item && <>
        {slider(["soft", "ขอบฟุ้ง", 0], {soft:item.soft ?? 50}, patch)}
        {slider(["strength", "ความเข้ม", 0], {strength:item.strength ?? 100}, patch)}
          {indices.length > 1 && <div className="rtPages">
            <button aria-label="รอยก่อนหน้า" disabled={page<=0} onClick={()=>selectSpot(indices[page-1])}><ChevronLeft/></button>
            {page+1}/{indices.length}
            <button aria-label="รอยถัดไป" disabled={page>=indices.length-1} onClick={()=>selectSpot(indices[page+1])}><ChevronRight/></button>
          </div>}

      </>}
    </div>
  );
}
