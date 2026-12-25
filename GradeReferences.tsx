import Dexie from "dexie";
import {referenceJPEG} from "./videoAI";

const library=new Dexie("StudioBN-ReferenceLooks");
library.version(1).stores({looks:"name"});
export type Direction={prompt:string;film:string;shots:boolean;variations:boolean};
export const defaults:Direction={prompt:"",film:"",shots:false,variations:false};
type Look={direction?:Direction;name:string;images:Blob[];refine:boolean};
const looks=library.table<Look,string>("looks");

export async function prepareRefs(files:File[],signal:AbortSignal){
  const images:Blob[]=[];
  for(const f of files){
    signal.throwIfAborted();
    images.push(await referenceJPEG(f,signal));
  }
  return images;
}
import React,{useRef,useState,useEffect} from "react";
import {ImagePlus,X} from "lucide-react";

function Thumbnail({file}:{file:File}){
  const [url,set]=useState("");
  useEffect(()=>{
    const src=URL.createObjectURL(file);
    set(src);
    return ()=>URL.revokeObjectURL(src);
  },[file]);
  return url?<img src={url} alt={file.name}/>:null;
}

export function GradeReferences({onChange,items}:{onChange:(files:File[],ids:string[],refine:boolean,direction:Direction)=>void;items:{id:string;name:string;src:string}[]}){
  const [direction,change]=useState(defaults);
  const [ids,pick]=useState<string[]>([]);
  const [refine,toggle]=useState(false);
  const [names,setNames]=useState<string[]>([]);
  const [name,title]=useState("");
  const [saving,busy]=useState(false);
  const [files,update]=useState<File[]>([]);
  const [warning,warn]=useState("");
  const input=useRef<HTMLInputElement>(null);
  function refresh(){looks.toCollection().primaryKeys().then(setNames).catch(()=>warn("เปิดคลัง REF ไม่ได้"))}
  useEffect(refresh,[]);
  useEffect(()=>{onChange(files,ids,refine,direction)},[files,ids,refine,direction]);
  function replace(next:File[]){
    warn(next.length>3?"ใช้ได้สูงสุด 3 รูป เลือกไว้เฉพาะ 3 รูปแรก":"");
    update(next.slice(0,3));
    
  }
  async function save(){
    if(!name.trim()||!files.length||saving)return;
    busy(true);
    try{
      const images=await prepareRefs(files,new AbortController().signal);
      await looks.add({name:name.trim(),images,refine,direction});
      refresh();title("");warn("บันทึกชุด REF ในอุปกรณ์แล้ว");
    }catch(e){warn(e.name==="ConstraintError"?"มีชื่อนี้อยู่แล้ว":"บันทึกไม่ได้ ลองตรวจสอบไฟล์และพื้นที่ว่าง")}
    finally{busy(false)}
  }
  async function load(key:string){
    try{
      const row=await looks.get(key);
      if(!row)throw Error();
      replace(row.images.map((b,i)=>new File([b],"ref"+i+".jpg",{type:"image/jpeg"})));
      toggle(row.refine);change(row.direction??defaults);
    }catch{warn("เปิดชุด REF ไม่ได้")}
  }
  return <div className="gradeRefs">
    <strong>ภาพอ้างอิง <small>REF · {files.length}/3</small></strong>
    <input hidden ref={input} type="file" accept="image/*" multiple aria-label="เลือกภาพอ้างอิง AI" onChange={e=>{
      replace([...files,...Array.from(e.currentTarget.files??[])]);
      e.currentTarget.value="";
    }}/>
    <div>{files.map((file,i)=><span key={i}>
      <Thumbnail file={file}/>
      <button type="button" aria-label={"ลบ REF "+(i+1)} onClick={()=>replace(files.filter((_,j)=>i!==j))}><X size={17}/></button>
    </span>)}
    {files.length<3&&<button type="button" aria-label="เพิ่มภาพอ้างอิง" onClick={()=>input.current?.click()}><ImagePlus size={22}/>เพิ่มรูป</button>}</div>
    <small role="status">{warning||(files.length?"AI จะหาโทนที่มีร่วมกันและปรับให้เข้ากับแสงในคลิป":"เว้นว่างเพื่อให้ AI เลือกโทนจากวิดีโอ")}</small>
    <details className="lookLibrary"><summary>คลังสไตล์ของฉัน · {names.length}</summary>
      {names.map(key=><div key={key}><button type="button" onClick={()=>load(key)}>{key}</button>
        <button type="button" aria-label={"ลบชุด "+key} onClick={async()=>{
          if(!confirm("ลบชุด "+key+" จากคลัง REF?"))return;
          try{await looks.delete(key);refresh()}catch{warn("ลบชุดไม่ได้")}
        }}><X size={16}/></button></div>)}
      <div><input aria-label="ชื่อชุด REF" placeholder="ชื่อชุด REF" maxLength={48} value={name} onChange={e=>title(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();save()}}}/>
        <button type="button" disabled={!name.trim()||!files.length||saving} onClick={save}>{saving?"กำลังเก็บ":"บันทึก"}</button></div>
    </details>
    <textarea aria-label="คำสั่งเกลี่ยสี" rows={2} maxLength={400} placeholder="เช่น ผิวใสขึ้น เงาอมฟ้า ลดเหลือง" value={direction.prompt} onChange={e=>change({...direction,prompt:e.target.value})}/>
    <label>จำลองฟิล์ม<select value={direction.film} onChange={e=>change({...direction,film:e.target.value})}>
      <option value="">ไม่ใช้</option><option value="Kodak">Kodak · อุ่น</option><option value="Fujifilm">Fujifilm · เย็น</option>
    </select></label>
    <article><label><input type="checkbox" checked={direction.variations} onChange={e=>change({...direction,variations:e.target.checked})}/>สร้าง 3 โทนให้เลือก</label></article>
    <>
      <label><input type="checkbox" checked={refine} onChange={e=>toggle(e.target.checked)}/>ตรวจผลแล้วปรับซ้ำอีก 1 รอบ</label>
      {!!items.length&&<details className="lookLibrary"><summary>เกลี่ยสีหลายคลิป · เพิ่มอีก {ids.length}</summary>
        {items.map(item=><label key={item.id}><input type="checkbox" checked={ids.includes(item.id)} onChange={e=>pick(e.target.checked?[...ids,item.id]:ids.filter(id=>id!==item.id))}/>
          <img loading="lazy" alt="" src={item.src}/>{item.name}</label>)}
      </details>}
    </>
    <small>รวมคลิปปัจจุบัน {1+ids.length} คลิป · สูงสุด {(1+ids.length)*(refine?2:1)+(direction.variations?2:0)} คำขอ AI</small>
    {!!ids.length&&<label><input type="checkbox" checked={direction.shots} onChange={e=>change({...direction,shots:e.target.checked})}/>จับคู่มุมกล้องด้วยภาพย่อจากคลิปแรกหลังปรับแทน REF</label>}
    {!!ids.length&&<small>คลิปอื่นจะบันทึกทันทีทีละคลิป งานที่เสร็จแล้วจะยังอยู่หากยกเลิก</small>}
  </div>;
}
