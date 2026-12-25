import React, { useState, useEffect } from "react";
import { RefreshCw } from "lucide-react";

const version = (doc: Document) =>
  doc.querySelector<HTMLMetaElement>('meta[name="studio-build"]')?.content;
const url = new URL(location.href);
const expected = url.searchParams.get("studio-update");
if (expected) {
  url.searchParams.delete("studio-update");
  url.searchParams.delete("nonce");
  history.replaceState(history.state, "", url);
}

async function refreshWorker() {
  if (!navigator.serviceWorker) return;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg || reg.scope !== location.origin + "/") return;
  await reg.update();
  const worker = reg.installing || reg.waiting || reg.active;
  if (!worker) return;
  await new Promise<void>((resolve, reject) => {
    function check() {
      if (worker.state === "installed")
        worker.postMessage({ type: "SKIP_WAITING" });
      if (worker.state === "activated" || worker.state === "redundant") {
        worker.removeEventListener("statechange", check);
        if (worker.state === "activated") resolve();
        else reject();
      }
    }
    worker.addEventListener("statechange", check);
    check();
  });
}

export function ForceUpdate() {
  const request = React.useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const [busy, setBusy] = useState(false);
  const [notice, show] = useState(
    expected
      ? expected === version(document)
        ? "ใช้เวอร์ชันล่าสุดแล้ว"
        : "เวอร์ชันยังไม่ตรง กรุณาลองอีกครั้ง"
      : "",
  );
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => show(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  async function update() {
    setBusy(true);
    show("");
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const nonce = Date.now().toString();
      const res = await fetch("/index.html?nonce=" + nonce, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) throw Error();
      const id = version(
        new DOMParser().parseFromString(await res.text(), "text/html"),
      );
      if (!id || controller.signal.aborted) throw Error();
      await Promise.race([
        refreshWorker(),
        new Promise((_, reject) =>
          controller.signal.addEventListener("abort", () => reject()),
        ),
      ]);
      if (controller.signal.aborted) return;
      const next = new URL(location.href);
      next.searchParams.set("studio-update", id);
      next.searchParams.set("nonce", nonce);
      location.replace(next.href);
    } catch {
      show("อัปเดตไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง");
      setBusy(false);
    } finally {
      clearTimeout(timer);
    }
  }
  return (
    <>
      <button
        aria-label={busy ? "กำลังอัปเดต" : "Force Update"}
        title="Force Update"
        className="forceUpdate"
        onClick={update}
        disabled={busy}
      >
        <RefreshCw />
      </button>
      {notice && (
        <div className="updateNotice" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
