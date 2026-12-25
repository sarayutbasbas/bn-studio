import { fetchEdit } from "./AccessCode";
import {softenJoin} from "./expandEdits";
import React, {useLayoutEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {Sparkles} from "lucide-react";
import {appHeaders, providers} from "./AccessCode";
import {AIProgress, recordDuration} from "./AIProgress";

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const edges=["nw","n","ne","e","se","s","sw","w"];
const requestSize=1536;

async function extend(source:Blob,layout,signal:AbortSignal,stage) {
  const endpoint=providers.OpenAI.endpoint;
  const ready=await fetchEdit(endpoint,{headers:appHeaders,signal,cache:"no-store"});
  if(!ready.ok) throw Error(ready.status===503 ? "กรุณาใส่คีย์ OpenAI ในตั้งค่า AI" : await ready.text());
  if(await ready.text()!=="ready")throw Error("บริการ AI ยังไม่พร้อม");
  const bitmap=await createImageBitmap(source);
  try {
    const {ratio,x,y,w,angle}=layout;
    const width=Math.round(Math.min(bitmap.width/w, Math.min(6144,6144*ratio,Math.sqrt(16000000*ratio))));
    const height=Math.round(width/ratio);
    const k=Math.min(1,requestSize/Math.max(width,height));
    const input=new OffscreenCanvas(Math.round(width*k),Math.round(height*k));
    const mask=new OffscreenCanvas(input.width,input.height);
    function place(ctx,kind){
      const W=ctx.canvas.width,H=ctx.canvas.height;
      const sw=w*W,sh=sw*bitmap.height/bitmap.width;
      ctx.save();
      ctx.translate(x*W,y*H);
      ctx.rotate(angle*Math.PI/180);
      if(kind==="mask"){
        const inset=Math.min(8,sw/10,sh/10);
        ctx.fillStyle="#fff";
        ctx.fillRect(-sw/2+inset,-sh/2+inset,sw-2*inset,sh-2*inset);
      }else {
        ctx.translate(-sw/2,-sh/2);
        ctx.drawImage(bitmap,0,0,sw,sh);
        if(kind==="restore")softenJoin(ctx,sw,sh,.018);
      }
      ctx.restore();
    }
    const ctx=input.getContext("2d")!;
    ctx.fillStyle="#888";
    ctx.fillRect(0,0,input.width,input.height);
    place(ctx,"source");
    place(mask.getContext("2d")!,"mask");
    const form=new FormData();
    form.set("mode","expand");
    form.set("image",await input.convertToBlob({type:"image/jpeg",quality:.95}),"photo.jpg");
    form.set("mask",await mask.convertToBlob({type:"image/png"}),"mask.png");
    signal.throwIfAborted();
    stage(12);
    const response=await fetchEdit(endpoint,{method:"POST",signal,body:form,headers:appHeaders});
    if(!response.ok)throw Error(await response.text() || "ขยายภาพไม่สำเร็จ");
    stage(92);
    const generated=await createImageBitmap(await response.blob());
    try {
      signal.throwIfAborted();
      const out=new OffscreenCanvas(width,height);
      const c=out.getContext("2d")!;
      c.imageSmoothingQuality="high";
      place(c,"restore");
      c.globalCompositeOperation="destination-over";
      c.drawImage(generated,0,0,width,height);
      return await out.convertToBlob({type:"image/jpeg",quality:.91});
    } finally {generated.close()}
  } finally {bitmap.close()}
}

export function ExpandCrop({canvas,a,photo,prepare,save,locked,change,notify}) {
  const host=canvas.current.parentElement;
  const [box,resize]=useState({width:host.clientWidth,height:host.clientHeight});
  const [pose,setPose]=useState({zoom:.78,dx:0,dy:0});
  const dialog=useRef<HTMLDialogElement>(null);
  const task=useRef<AbortController|null>(null);
  const [stage,progress]=useState(0);
  const [error,warn]=useState("");
  const points=useRef(new Map<number,number[]>());
  const drag=useRef<any>(null);
  const turned=a.rotation%180;
  const aspect=turned?photo.height/photo.width:photo.width/photo.height;
  const ratio=a.ratio || aspect;
  const label=a.cropLabel?.replace(":"," × ") || (a.ratio ? ratio.toFixed(2)+" × 1" : "ต้นฉบับ");
  const W=Math.max(1,Math.min(box.width-40,(box.height-108)*ratio)), H=W/ratio;
  const sw=Math.min(W,H*aspect)*pose.zoom,sh=sw/aspect;
  const x=clamp(pose.dx,-.5,.5),y=clamp(pose.dy,-.5,.5);
  const angle=a.angle || 0;
  const rad=angle*Math.PI/180;
  const gap=[-1,1].some(i=>[-1,1].some(j=>{
    const u=(i*.5-x)*W,v=(j*.5-y)*H;
    return Math.abs(u*Math.cos(rad)+v*Math.sin(rad))>sw/2+.1 ||
      Math.abs(v*Math.cos(rad)-u*Math.sin(rad))>sh/2+.1;
  }));
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(()=>resize({width:host.clientWidth,height:host.clientHeight}));
    observer.observe(host);
    return ()=>{observer.disconnect();task.current?.abort()};
  },[host]);
  useLayoutEffect(()=>{
    const el=canvas.current;
    el.style.width=sw+"px";
    el.style.height=sh+"px";
    el.style.transform="translate("+x*W+"px,"+(y*H-22)+"px) rotate("+angle+"deg)";
    return ()=>{el.style.width=el.style.height=el.style.transform=""};
  },[sw,sh,W,H,x,y,angle]);
  function begin(edge=""){
    const [p,q]=Array.from(points.current.values());
    if(!p)return;
    drag.current={edge,p,pose,W,H,d:q?Math.hypot(p[0]-q[0],p[1]-q[1]):0};
  }
  function move(e){
    if(!points.current.has(e.pointerId))return;
    points.current.set(e.pointerId,[e.clientX,e.clientY]);
    const [p,q]=Array.from(points.current.values()),start=drag.current;
    const dx=p[0]-start.p[0],dy=p[1]-start.p[1],edge=start.edge;
    const initial=start.pose;
    if(q && start.d){
      setPose({...initial,zoom:clamp(initial.zoom*Math.hypot(p[0]-q[0],p[1]-q[1])/start.d,.35,3)});
    }else if(edge){
      const dw=edge.includes("e")?dx:edge.includes("w")?-dx:0;
      const dh=edge.includes("s")?dy:edge.includes("n")?-dy:0;
      const fw=Math.max(50,start.W+dw),fh=Math.max(50,start.H+dh);
      if(!locked){
        const next=clamp(fw/fh,.4,2.5);
        change({ratio:next,cropSource:"free"},true);
        setPose({...initial,zoom:clamp(initial.zoom*Math.min(start.W,start.H*aspect)/Math.min(fw,fh*aspect),.35,3)});
      }else{
        const factor=Math.abs(dw)>Math.abs(dh)?fw/start.W:fh/start.H;
        setPose({...initial,zoom:clamp(initial.zoom/factor,.35,3)});
      }
    }else setPose({...initial,dx:clamp(initial.dx+dx/W,-.5,.5),dy:clamp(initial.dy+dy/H,-.5,.5)});
  }
  function cancel(){

    task.current?.abort();
    task.current=null;
    dialog.current?.close();
    progress(0);warn("");
  }
  async function generate(){
    if(task.current)return;
    if(!navigator.onLine)return notify("ต้องเชื่อมต่ออินเทอร์เน็ตเพื่อขยายภาพด้วย AI");
    const controller=new AbortController();
    task.current=controller;
    const start=performance.now();
    dialog.current!.showModal();
    progress(1);
    try{
      const source=await prepare();
      controller.signal.throwIfAborted();
      const layout={ratio,x:.5+x,y:.5+y,w:sw/W,angle};
      const output=await extend(source,layout,controller.signal,progress);
      controller.signal.throwIfAborted();
      recordDuration("edit",start);
      await save(output,layout,controller.signal);
    }catch(e){
      if(!controller.signal.aborted)warn(e.message || "ขยายภาพไม่สำเร็จ");
    }finally{
      if(task.current===controller){task.current=null;progress(0)}
    }
  }
  return <>
    <button className="generateExtent" disabled={!gap} onClick={generate}><Sparkles/>สร้าง</button>
    {createPortal(<div className="expandStage"
      onPointerDown={e=>{
        e.currentTarget.setPointerCapture(e.pointerId);
        points.current.set(e.pointerId,[e.clientX,e.clientY]);
        begin((e.target as HTMLElement).dataset.edge);
      }}
      onPointerMove={move}
      onLostPointerCapture={e=>{points.current.delete(e.pointerId);begin()}}
      onWheel={e=>setPose({...pose,zoom:clamp(pose.zoom*Math.exp(-e.deltaY*.002),.35,3)})}>
      <div className="cropFrame" style={{width:W,height:H,left:(box.width-W)/2,top:(box.height-H)/2-22}}>
        {edges.map((edge,i)=><i key={edge} data-edge={edge} style={{
          left:[0,50,100,100,100,50,0,0][i]+"%",top:[0,0,0,50,100,100,100,50][i]+"%"
        }}/>)}
      </div>
      <small>{label} · {gap?"AI · ลากหรือจีบภาพเพื่อจัดพื้นที่":"ย่อภาพเพื่อเพิ่มพื้นที่"}</small>
    </div>,host)}
    {createPortal(<dialog className="onlineEdit flashDialog expandDialog" ref={dialog}
      onCancel={e=>{e.preventDefault();cancel()}}>
      <div>{stage ? <AIProgress kind="edit" stage={stage} label="กำลังขยายภาพด้วย AI…" notice={stage>=12} cancel={cancel}/>
 : <><p role="alert">{error}</p><button className="outline" onClick={cancel}>ปิด</button></>}</div>
    </dialog>,document.body)}
  </>;
}
