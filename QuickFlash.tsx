import { fetchEdit } from "./AccessCode";
import {compactPhoto} from "./EditStorage";
import { appHeaders, providers } from "./AccessCode";
import React, { useEffect, useRef, useState } from "react";
import { AIProgress, recordDuration } from "./AIProgress";

export function QuickFlash({ confirmRetry, prepare, save, close, dialog, minimize, name }) {
  const provider = "OpenAI";
  const { endpoint } = providers[provider];
  const [hidden,setHidden]=useState(false);
  const [progress,setProgress]=useState(0);
  const result=useRef<Blob|null>(null);
  const startedAt=useRef(0);
  const latest=useRef({close,save});
  latest.current={close,save};
  function background(){
    dialog.current?.close();
    setHidden(true);
    minimize();
  }
  const task = useRef<AbortController | null>(null);
  const [status, setStatus] = useState("กำลังตรวจสอบบริการ");
  const [error, setError] = useState("");
  const [percent, setPercent] = useState(1);
  const [sent, setSent] = useState(false);
  const [saving, setSaving] = useState(false);
  function cancel() {
    if (saving) return;
    task.current?.abort();
    close(false);
  }
  async function run() {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    const signal = controller.signal;
    setError("");
    setSent(false);
    setPercent(1);
    const started = performance.now();
    startedAt.current=started;
    let upload=started, received=started, generation=0;
    const retrySave=!!result.current;
    try {
      if(!retrySave){
        if (!navigator.onLine) throw Error("ต้องเชื่อมต่ออินเทอร์เน็ตเพื่อใช้แฟลช AI");
        setStatus("กำลังเตรียมภาพ");
        const checkService = async () => {
          const res = await fetchEdit(endpoint, {
            signal,
            headers: appHeaders,
            cache: "no-store",
          });
          if (res.status === 503)
            throw Error("กรุณาใส่คีย์ " + provider + " ในตั้งค่า AI ข้างปุ่มรีเฟรชที่หน้าแรก");
          if ([400, 403].includes(res.status)) throw Error(await res.text());
          if (!res.ok || (await res.text()) !== "ready")
            throw Error("บริการ AI ยังไม่พร้อม");
        };
        // Only upload once both the local JPEG and service check are ready.
        const [,photo]=await Promise.all([checkService(),prepare(signal)]);
        signal.throwIfAborted();
        const body = new FormData();
        body.set("image",photo,"photo.jpg");
        body.set("mode", "flash");
        setSent(true);
        setPercent(10);
        setStatus("กำลังเติมแสงแฟลชด้วย " + provider + "…");
        upload=performance.now();
        const response = await fetchEdit(endpoint, {
          method: "POST",
          signal,
          body,
          headers: appHeaders,
        });
        if (!response.ok) {
          throw Error(
            response.headers.get("content-type")?.startsWith("text/plain")
              ? await response.text()
              : response.status === 429
                ? provider + " จำกัดการใช้งาน โปรดตรวจสอบโควตา"
                : "การเชื่อมต่อขัดข้อง (" + response.status + ") โปรดตรวจสอบก่อนส่งซ้ำ",
          );
        }
        setPercent(95);
        generation=Number(response.headers.get("X-Flash-Ms"))||0;
        result.current = await compactPhoto(await response.blob());
        received=performance.now();
      }
      signal.throwIfAborted();
      setStatus("กำลังใช้ฟิลเตอร์");
      setPercent(98);
      setSaving(true);
      if (!(await latest.current.save(result.current, provider))) throw Error("เปิดผลลัพธ์ไม่ได้");
      if(!retrySave){
        const end=performance.now();
        recordDuration("flash",started);
        try{
          localStorage.setItem("studio-flash-timing",JSON.stringify({
            prepare:upload-started, generation, network:Math.max(0,received-upload-generation),
            save:end-received,total:end-started
          }));
        }catch{}
      }
      setPercent(100);
      setStatus("เพิ่มแฟลชแล้ว");
      await new Promise(requestAnimationFrame);
      if (!signal.aborted) latest.current.close(true);
    } catch (e) {
      if (!signal.aborted) setError(e.message);
    } finally {
      if (task.current === controller) {
        task.current = null;
        if (!signal.aborted) {
          setStatus("");
          setSaving(false);
        }
      }
    }
  }
  useEffect(() => {
    dialog.current.showModal();
    run();
    return () => {
      task.current?.abort();
      task.current = null;
    };
  }, []);
  return (
    <>
    {hidden && <button className="flashStatus" onClick={()=>{setHidden(false);dialog.current?.showModal()}}>
      {error?"ตรวจสอบแฟลช":saving?"กำลังบันทึกแฟลช":"แฟลช "+progress+"%"} · {name}
    </button>}
    <dialog
      ref={dialog}
      className="onlineEdit flashDialog"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      onClick={(e) => {
        if (!status && e.target === dialog.current) cancel();
      }}
    >
      <div>
        {status ? (
          <AIProgress
            key={startedAt.current}
            kind="flash"
            background={sent && !saving ? background : undefined}
            label={status}
            stage={percent}
            onProgress={setProgress}
            cancel={saving ? undefined : cancel}
            notice={sent && !saving}
          />
        ) : (
          <>
            <strong>แฟลช AI · OpenAI</strong>
            <small>{name}</small>
            {error && (
              <p role="alert">
                {error}
                {error.includes("OpenAI Platform") && (
                  <>
                    <br />
                    <a
                      style={{ color: "#9bd0ff" }}
                      href="https://platform.openai.com/usage"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      เปิด OpenAI Platform
                    </a>
                  </>
                )}
              </p>
            )}
            <button className="blue" onClick={async()=>{if(result.current || await confirmRetry())run()}}>
              {result.current?"ลองบันทึกอีกครั้ง":"ลองอีกครั้ง"}
            </button>
            <button className="outline" onClick={cancel}>
              ยกเลิก
            </button>
          </>
        )}
      </div>
    </dialog>
    </>
  );
}
