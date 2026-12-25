import React, { useEffect, useState } from "react";
import { Monitor } from "lucide-react";
import { renderLink } from "./remoteRender";
export default function MacReceiver() {
  const [code, setCode] = useState(""),
    [message, status] = useState("กำลังเชื่อมต่อ…");
  const [job, setJob] = useState(() => new AbortController());
  const [active, setActive] = useState(true);
  useEffect(() => {
    setActive(true);
    void renderLink(job.signal, status, setCode)
      .then(
        () => status("ส่งไฟล์กลับแล้ว"),
        (e) => status(job.signal.aborted ? "ยกเลิกแล้ว" : e.message),
      )
      .finally(() => {
        setActive(false);
        setCode("");
      });
    return () => job.abort();
  }, [job]);
  return (
    <section className="macReceiver">
      <div>
        <Monitor size={34} />
        <h1>StudioBN · Mac mini</h1>
        <p role="status">{message}</p>
        {code && (
          <>
            <strong>{code.match(/.{4}/g)?.join(" ")}</strong>
            <p>กรอกรหัสนี้ในหน้าส่งออกวิดีโอของเครื่องที่ต้องการจับคู่เท่านั้น</p>
          </>
        )}
        <p>เปิดแท็บนี้ไว้และให้ Mac ตื่นอยู่จนกว่าจะส่งไฟล์เสร็จ</p>
        <button
          onClick={() => (active ? job.abort() : setJob(new AbortController()))}
        >
          {active ? "ยกเลิก" : "สร้างรหัสใหม่"}
        </button>
      </div>
    </section>
  );
}
