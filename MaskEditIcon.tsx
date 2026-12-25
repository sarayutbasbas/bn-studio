import React from "react";
import { CircleDashed, Pencil } from "lucide-react";

export function MaskEditIcon() {
  return (
    <span className="maskEditIcon" aria-hidden="true">
      <CircleDashed />
      <Pencil />
    </span>
  );
}
