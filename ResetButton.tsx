import React from "react";
import { RotateCcw } from "lucide-react";
import { useEditorDialog } from "./EditorDialog";

export function ResetButton({name, reset, message, label}: {
  name:string;
  reset:()=>void;
  message?:string;
  label?:string;
}) {
  const {ask,dialog}=useEditorDialog();
  return <>
    <button type="button" className="outline resetSection" aria-label={label ?? "รีเซ็ต"+name}
      onClick={async()=>{
        if(await ask({title:"รีเซ็ต"+name+"?",message:message ?? "คืนค่าเฉพาะ"+name+" โดยเก็บการปรับแต่งอื่นไว้",action:"รีเซ็ต",destructive:true}))
          reset();
      }}><RotateCcw aria-hidden="true"/></button>
    {dialog}
  </>;
}
