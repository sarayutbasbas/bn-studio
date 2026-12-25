import { ResetButton } from "./ResetButton";
import React from "react";
import { Eye, EyeOff, ChevronDown, ChevronUp, Undo2, Brush, Eraser } from "lucide-react";
import { ThumbRange } from "./MaskInput";

export function BrushHeader({title, leading = null as React.ReactNode, children, done, cancel = undefined, reset = null as React.ReactNode, disabled = false}) {
  return (
    <div className="title brushHeader">
      {leading || <span className="panelTitle">{title}</span>}
      <div className="spacer" />
      <div className="focusActions">{children}</div>
      {cancel && <button type="button" className="outline finishSecondary" onClick={cancel}>ยกเลิก</button>}
      {reset}
      <button className="outline finishSecondary" disabled={disabled} onClick={done}>เสร็จสิ้น</button>
    </div>
  );
}

export function MaskFoldButton({folded,onFold,menu="มาสก์"}) {
  return <button type="button" aria-label={(folded ? "กางเมนู" : "หุบเมนู")+menu}
    aria-expanded={!folded} onClick={onFold}>
    {folded ? <ChevronUp/> : <ChevronDown/>}
  </button>;
}

export function MaskBrushHeader({erase, setErase, overlay, toggle, hasStrokes, undo, clear, done, folded, onFold}) {
  const Visibility = overlay ? Eye : EyeOff;
  return (
    <BrushHeader leading={<MaskBrushModes erase={erase} setErase={setErase}/>} title="แก้ไขมาสก์" reset={hasStrokes && <ResetButton name="รอยแปรงมาสก์" label="ล้างรอยแปรง" reset={clear}/>} done={done}>
        <button aria-label="แสดงมาสก์" aria-pressed={overlay} onClick={toggle}>
          <Visibility/>
        </button>
        <MaskFoldButton folded={folded} onFold={onFold}/>
        <button aria-label="ย้อนรอยล่าสุด" disabled={!hasStrokes} onClick={undo}><Undo2/></button>

    </BrushHeader>
  );
}

export function MaskBrushControls({mask}) {
  return (
    <div className="focusTools">
      <div className="slider thumbOnly">
        <span>ขนาดแปรง<output>{mask.radius}</output></span>
        <ThumbRange min={1} max={35} step={1} value={mask.radius} label="ขนาดแปรง"
          gradient="" set={n => mask.setRadius(n)} reset={() => mask.setRadius(6)} end={() => {}} />
      </div>
    </div>
  );
}

export function MaskBrushModes({erase,setErase, children = null as React.ReactNode, disabled = false}) {
  return (
    <div className="focusActions brushModesRow" role="group" aria-label="เครื่องมือมาสก์">
        <button aria-label="เพิ่ม" disabled={disabled} aria-pressed={erase===false} onClick={()=>setErase(false)}>
          <Brush/>
        </button>
        <button aria-label="ลบ" disabled={disabled} aria-pressed={erase===true} onClick={()=>setErase(true)}>
          <Eraser/>
        </button>
        {children}
    </div>
  );
}
