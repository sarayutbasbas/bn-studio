import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Settings,
  X,
  KeyRound,
  RefreshCw,
  RotateCcw,
  ExternalLink,
  ChevronDown,
  SlidersHorizontal,
  Check,
  LoaderCircle,
} from "lucide-react";
import { appHeaders, providers } from "./AccessCode";

export function AISettings() {
  const [open, show] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  return (
    <>
      <button
        aria-label="ตั้งค่า AI"
        className="forceUpdate"
        onClick={() => show(true)}
      >
        <Settings />
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className="editorDialog studioAbout aiSettings"
            aria-label="ตั้งค่า AI"
            onCancel={() => show(false)}
            onClick={(e) => {
              if (e.target === dialog.current) show(false);
            }}
          >
            <div>
              <div className="aboutHeading">
                <h2>ตั้งค่า AI</h2>
                <button className="popupClose" aria-label="ปิดการตั้งค่า" onClick={() => show(false)}>
                  <X />
                </button>
              </div>
              {Object.keys(providers).map((provider) => (
                <ProviderUsage key={provider} provider={provider} />
              ))}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}

type Quota = {
  daily: number;
  monthly: number;
  today: number;
  thisMonth: number;
  tokenLimit: number;
  tokens: number;
  unknown: number;
  flash: number;
  edit: number;
  rejection?: { message: string };
};
function ProviderUsage({ provider }) {
  const { endpoint, dashboard } = providers[provider];
  const [key, setKey] = useState("");
  const [q, setQuota] = useState<Quota | null>(null);
  const [message, status] = useState("");
  const [editing, edit] = useState(false);
  const [resetting, confirmReset] = useState(false);
  const [pending, busy] = useState(false);
  const [loaded, finish] = useState(false);
  const [failed, fail] = useState(false);
  const [limits, setLimits] = useState(["", "", ""]);
  async function update(action = "read") {
    busy(true);
    if (action === "read" && !q) finish(false);
    status("");
    try {
      if (action === "key") {
        if (!window.isSecureContext) throw Error("กรุณาเปิดผ่าน HTTPS ก่อนบันทึกคีย์");
        const response = await fetch(endpoint + "&configure", {
          method: "POST",
          headers: { ...appHeaders, "X-Studio-Action": action },
          body: key.trim(),
        });
        if (!response.ok) throw Error("บันทึกไม่ได้ กรุณาลองอีกครั้ง");
        setKey("");
        confirmReset(false);
        const { changed } = await response.json();
        status(changed ? "บันทึกคีย์แล้ว · เริ่มนับใหม่" : "คีย์เดิม · คงยอดที่ใช้ไว้");
      }
      const save = action === "limits";
      const headers = { ...appHeaders };
      if (action === "reset") Object.assign(headers, {"X-Studio-Action":"reset"});
      if (save)
        Object.assign(headers, {
          "X-Studio-Daily": limits[0],
          "X-Studio-Monthly": limits[1],
          "X-Studio-Tokens": limits[2],
        });
      const response = await fetch(endpoint + "&usage", {
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
        headers,
        method: save || action === "reset" ? "POST" : "GET",
      });
      fail(false);
      if (response.status === 503) {
        setQuota(null);
        status(action === "key" ? "บันทึกไม่ได้ ตรวจสอบการอนุญาตคุกกี้" : "");
        return;
      }
      if (!response.ok) throw Error("ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง");
      const { quota } = await response.json();
      if (action === "key") edit(false);
      setQuota(quota);
      setLimits([quota.daily, quota.monthly, quota.tokenLimit].map(String));
      if (action === "reset") {
        confirmReset(false);
        status("รีเซ็ตยอดใช้งานเป็น 0 แล้ว");
      }
      if (save) status("บันทึกเพดานแล้ว");
    } catch (e) {
      status(
        e.name === "TimeoutError" ? "การเชื่อมต่อหมดเวลา กรุณาลองอีกครั้ง" : e.message,
      );
      fail(action === "read");
    } finally {
      busy(false);
      finish(true);
    }
  }
  useEffect(() => {
    update();
  }, []);
  const valid = limits.every(
    (v, i) => /^\d{1,12}$/.test(v) && (i === 2 || Number(v) <= 100000),
  );
  if (!loaded)
    return (
      <div className="aiSkeleton" role="status" aria-label="กำลังโหลดการตั้งค่า">
        <div />
        <div />
        <div />
        <div />
        <div />
      </div>
    );
  const limited =
    q &&
    (q.today >= q.daily ||
      q.thisMonth >= q.monthly ||
      (!!q.tokenLimit && (q.tokens >= q.tokenLimit || !!q.unknown)));
  const buttonIcon = pending ? (
    <LoaderCircle className="flashSpin" />
  ) : (
    <RefreshCw />
  );
  return (
    <div className="aiBody" aria-busy={pending}>
      <div className="aiProvider">
        <i>
          <KeyRound />
        </i>
        <b>{provider}</b>
        {q && (
          <span>
            <Check /> บันทึกคีย์แล้ว
          </span>
        )}
      </div>
      {failed && !q && !editing ? (
        <button
          className="aiPrimary"
          disabled={pending}
          onClick={() => update()}
        >
          {buttonIcon}ลองอีกครั้ง
        </button>
      ) : !q || editing ? (
        <>
          <label className="aiField">
            API Key หรือรหัส StudioBN
            <input
              type="password"
              aria-label={provider + " API Key"}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="วางคีย์หรือรหัส 20 ตัว"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          <p>
            ระบบจะใช้คีย์นี้กับแฟลชและการแต่งภาพ AI โดยไม่ตรวจคีย์ตอนบันทึก{" "}
            {q && "หากเปลี่ยนคีย์จะเริ่มนับยอดใหม่"}
          </p>
          <button
            className="aiPrimary"
            disabled={pending || !key.trim()}
            onClick={() => update("key")}
          >
            <Check />
            บันทึกคีย์ {provider}
          </button>
          {q && (
            <button
              disabled={pending}
              onClick={() => {
                edit(false);
                setKey("");
                status("");
              }}
            >
              ยกเลิก
            </button>
          )}
        </>
      ) : (
        <>
          <div className="aiBalance">
            <div>โทเคนคงเหลือตามเพดานเดือนนี้</div>
            <b>
              {q.unknown
                ? "ไม่ทราบ"
                : q.tokenLimit
                  ? Math.max(0, q.tokenLimit - q.tokens).toLocaleString()
                  : "ไม่จำกัด"}
            </b>
            {!!q.tokenLimit && !q.unknown && (
              <div className="aiTrack">
                <i
                  style={{
                    width: Math.min(100, (100 * q.tokens) / q.tokenLimit) + "%",
                  }}
                />
              </div>
            )}
            <div>ใช้แล้ว {q.tokens.toLocaleString()} โทเคน</div>
            <dl>
              <dt>คำขอวันนี้</dt>
              <dd>
                {q.today} / {q.daily}
              </dd>
              <dt>คำขอเดือนนี้</dt>
              <dd>
                {q.thisMonth} / {q.monthly}
              </dd>
              <dt>แฟลช AI · แต่งภาพ</dt>
              <dd>
                {q.flash} · {q.edit}
              </dd>
            </dl>
          </div>
          {!!q.unknown && <p>ขาดข้อมูลโทเคน {q.unknown} ครั้ง</p>}
          {limited && <p role="alert">หยุดส่งภาพตามเพดานที่ตั้งไว้</p>}
          {q.rejection && <p role="alert">{q.rejection.message}</p>}
          <details className="aiLimits">
            <summary>
              <SlidersHorizontal />
              ตั้งเพดานการใช้งาน
              <ChevronDown />
            </summary>
            {["ครั้งต่อวัน", "ครั้งต่อเดือน", "โทเคนต่อเดือน"].map((label, i) => (
              <label key={label}>
                {label}
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={limits[i]}
                  onChange={(e) =>
                    setLimits(
                      limits.map((v, j) => (i === j ? e.target.value : v)),
                    )
                  }
                />
              </label>
            ))}
            <p>จำนวนครั้ง 0 คือหยุดใช้ · โทเคน 0 คือไม่จำกัด</p>
            <button
              className="aiPrimary"
              disabled={pending || !valid}
              onClick={() => update("limits")}
            >
              บันทึกเพดาน
            </button>
          </details>
          {resetting ? (
            <>
              <p>รีเซ็ตยอดคำขอและโทเคนในเบราว์เซอร์นี้เป็น 0 หรือไม่? คีย์และเพดานเดิมจะยังอยู่ ยอดในบัญชี OpenAI จะไม่เปลี่ยน</p>
              <div className="aiActions">
                <button disabled={pending} onClick={() => confirmReset(false)}>
                  ยกเลิก
                </button>
                <button
                  className="aiDanger"
                  disabled={pending}
                  onClick={() => update("reset")}
                >
                  ยืนยันรีเซ็ต
                </button>
              </div>
            </>
          ) : (
            <div className="aiActions">
              <button
                className="aiPrimary"
                disabled={pending}
                onClick={() => update()}
              >
                {buttonIcon}อัปเดตยอด
              </button>
              <button
                disabled={pending}
                onClick={() => {
                  edit(true);
                  status("");
                }}
              >
                <KeyRound />
                เปลี่ยนคีย์
              </button>
            </div>
          )}
          <FlashTiming/>
          <div className="aiLinks">
            <a href={dashboard} target="_blank" rel="noopener noreferrer">
              ยอดบัญชี OpenAI
              <ExternalLink />
            </a>
            {!resetting && (
              <button
                className="aiDanger"
                disabled={pending}
                onClick={() => confirmReset(true)}
              >
                <RotateCcw />
                รีเซ็ตยอดใช้งาน
              </button>
            )}
          </div>
        </>
      )}
      {message && <p role="status">{message}</p>}
      <p className="aiHint">
        ยอดและเพดานแยกตามเบราว์เซอร์นี้ นับตามเวลาไทย คำขอสุดท้ายอาจเกินเพดานได้
        ล้างคุกกี้แล้วต้องใส่คีย์ใหม่
      </p>
    </div>
  );
}

function FlashTiming(){
  try{
    const timing=JSON.parse(localStorage.getItem("studio-flash-timing")||"null");
    if(!timing)return null;
    const labels={prepare:"เตรียมรูปและตรวจบริการ",generation:"รอผลจาก OpenAI",network:"รับส่งข้อมูลและงานเซิร์ฟเวอร์",save:"เปิดและบันทึกผล"};
    const format=n=>(n/1000).toFixed(2)+" วินาที";
    return <details className="flashTiming">
      <summary>แฟลชล่าสุด · {format(timing.total)}</summary>
      <dl>{Object.entries(labels).map(([key,label])=>
        <React.Fragment key={key}><dt>{label}</dt><dd>{format(timing[key])}</dd></React.Fragment>)}</dl>
    </details>
  }catch{return null}
}
