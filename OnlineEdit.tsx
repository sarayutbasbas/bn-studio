import { fetchEdit } from "./AccessCode";
import { AIProgress, recordDuration } from "./AIProgress";
import {appHeaders,providers} from "./AccessCode";
import React, {useEffect, useRef, useState} from "react";

const looks = {
  "แฟลช": "จำลองแฟลชหน้ากล้อง ให้ผิวสว่างอย่างเป็นธรรมชาติ รักษาเงาใบหน้า รายละเอียดเมคอัพและสีลิป เพิ่มประกายที่โหนกแก้มและสันจมูกเล็กน้อย ลดแสงฉากหลัง ห้ามให้ผิวขาวจ้า",
  "แสงนุ่ม": "เพิ่มแสงนุ่มจากหน้าต่างด้านข้าง ให้ใบหน้าดูมีมิติ คงสีผิวและรายละเอียดเครื่องสำอาง",
  "แก้ย้อนแสง": "เปิดเงาบนตัวแบบอย่างสมจริง รักษารายละเอียดท้องฟ้าและฉากหลัง"
};
export function OnlineEdit({prepare,save,close,provider}){
  const {endpoint}=providers[provider];
  const ref=useRef<HTMLDialogElement>(null);
  const [photo,setPhoto]=useState<Blob>(), [result,setResult]=useState<Blob>();
  const [src,setSrc]=useState(""), [original,showOriginal]=useState(false);
  const [prompt,setPrompt]=useState(looks.แฟลช);
  const [status,setStatus]=useState("กำลังตรวจสอบบริการ"), [error,setError]=useState("");
  const [ready,setReady]=useState(false);
  const image=original?photo:result||photo;
  useEffect(()=>{
    if(!image)return;
    const url=URL.createObjectURL(image);
    setSrc(url);
    return ()=>URL.revokeObjectURL(url);
  },[image]);
  async function check(){
    setStatus("กำลังตรวจสอบบริการ");
    setError("");
    try{
      if(!navigator.onLine)throw Error("ต้องเชื่อมต่ออินเทอร์เน็ตเพื่อใช้ AI ออนไลน์");
      const response=await fetchEdit(endpoint,{headers:appHeaders,cache:"no-store"});
      if(response.status===503)throw Error("กรุณาใส่คีย์ "+provider+" ในตั้งค่า AI ข้างปุ่มรีเฟรชที่หน้าแรก");
      if([400,403].includes(response.status))throw Error(await response.text());
      if(!response.ok||await response.text()!=="ready")throw Error("บริการ AI ยังไม่พร้อม");
      setStatus("กำลังเตรียมภาพ");
      setPhoto(await prepare());
      setReady(true);
    }catch(e){setError(e.message)}finally{setStatus("")}
  }
  useEffect(()=>{ref.current.showModal();check()},[]);
  async function edit(){
    const started=performance.now();
    setError("");
    setStatus("กำลังแต่งภาพด้วย "+provider+"…");
    try{
      const body=new FormData();
      body.set("image",photo,"photo.jpg");
      body.set("prompt",prompt.trim());
      const response=await fetchEdit(endpoint,{method:"POST",headers:appHeaders,body});
      if(!response.ok)throw Error(response.headers.get("content-type")?.startsWith("text/plain")?await response.text():response.status===429?provider+" จำกัดการใช้งาน โปรดตรวจสอบโควตา":"การเชื่อมต่อขัดข้อง ("+response.status+") โปรดตรวจสอบก่อนส่งซ้ำ");
      const blob=await response.blob();
      const bitmap=await createImageBitmap(blob);
      bitmap.close();
      recordDuration("edit",started);
      setResult(blob);
      showOriginal(false);
    }catch(e){setError(e.message)}finally{setStatus("")}
  }
  return <dialog ref={ref} className="onlineEdit" onCancel={e=>{e.preventDefault();if(!status)close()}}
    onClick={e=>{if(e.target===ref.current&&!status)close()}}>
    <div>
      {!status && <strong>แต่งภาพด้วย {provider}</strong>}
      {!status && src && <img src={src} alt={result&&!original?"ผลลัพธ์ AI":"ภาพที่จะส่ง"}/>}
      {status && <AIProgress kind={status.startsWith("กำลังแต่ง")?"edit":"process"} label={status}/>}
      {error && <p role="alert">{error}{error.includes("OpenAI Platform") && <><br/><a style={{color:"#9bd0ff"}} href="https://platform.openai.com/usage" target="_blank" rel="noopener noreferrer">เปิด OpenAI Platform</a></>}</p>}
      {!status && (result ? <>
        <button className="outline" onClick={()=>showOriginal(!original)}>{original?"ดูผล AI":"ดูก่อนแต่ง"}</button>
        <button className="blue" onClick={async()=>{
          setStatus("กำลังบันทึก");
          if(await save(new File([result],"StudioBN-AI-"+Date.now()+"."+result.type.split("/")[1],{type:result.type})))close();
          else {setStatus("");setError("บันทึกไม่สำเร็จ กรุณาลองใหม่")}
        }}>บันทึกเป็นรูปใหม่</button>
      </> : ready ? <>
        <div className="lightingChoices">{Object.entries(looks).map(([name,text])=>
          <button key={name} aria-pressed={prompt===text} onClick={()=>setPrompt(text)}>{name}</button>)}</div>
        <textarea aria-label="คำสั่งแต่งภาพ" maxLength={1200} rows={4} value={prompt} onChange={e=>setPrompt(e.target.value)}/>
        <p>เมื่อกดส่ง StudioBN จะส่งภาพที่แสดงและคำสั่งไปยัง {provider} มีค่าใช้จ่ายตามบัญชี API ผลลัพธ์อาจเปลี่ยนรายละเอียดใบหน้าและขนาดภาพ</p>
        <button className="blue" disabled={!prompt.trim()} onClick={edit}>ส่งให้ {provider} แต่งภาพ</button>
      </> : <button className="outline" onClick={check}>ลองอีกครั้ง</button>)}
      {!status && <button onClick={close}>ปิด</button>}
    </div>
  </dialog>
}
