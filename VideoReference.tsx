import { MatchPicker } from "./MatchPicker";
import { swatch, type MatchPair } from "./colorMatch";
import { Pipette, Scan, Film } from "lucide-react";
import { expandMatch, nodes, renderNodes } from "./gradeStack";
import { bakePixels, downloadCube } from "./Cube";
import { filmDefaults } from "./filmSettings";
import { captureMatch } from "./matchScene";
import { ValueEditor } from "./EditorUX";
import React, { useEffect, useRef, useState } from "react";
import { X, Images, Palette, EyeOff, Eye } from "lucide-react";
import { analyzeVideo, fitVideo, still, type Reference } from "./videoMatch";

import { videoURL, type Grade } from "./videoGrade";

const modes = [
  "Natural",
  "Cinematic",
  "Exact Match",
  "Portrait",
  "Color Only",
  "Light Only",
];
export function useReference(
  saved: { image: string; x: number; y: number; hidden: boolean } | undefined,
  save: (data: typeof saved) => Promise<void>,
  grade: Grade,
  frame: () => HTMLVideoElement | HTMLCanvasElement,
  apply: (g: Grade) => void,
  notify: (s: string) => void,
  mode: number,
  selectMode: (value: number) => void,
  library: {
    index: number;
    time: () => number;
    saveLook: (data: Uint8Array, ref: string) => Promise<boolean>;
    items: { id: string; src: string; name?: string }[];
    editedClips: { id:string; name?:string; src:string }[];
    file: File;
    luts: Grade["cube"][];
    load: (id: string) => Promise<File>;
    read: (
      id: string,
    ) => Promise<{ videoGrade?: Grade; videoRecovery?: Grade }>;
    save: (
      id: string,
      g: Grade,
      file: File,
      signal: AbortSignal,
    ) => Promise<void>;
    ask: (options: {
      title: string;
      message?: string;
      content?: React.ReactNode;
      action: string;
    }) => Promise<boolean>;
  },
) {
  const [media, setMedia] = useState<{
    url: string;
    movie: boolean;
    analysis?: Reference;
  }>(() => (saved?.image ? { url: saved.image, movie: false } : undefined));
  const [show, toggle] = useState(!saved?.hidden);
  const [position, move] = useState({ x: saved?.x ?? 0, y: saved?.y ?? 0 });
  const image = useRef(saved?.image);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    w: number;
    h: number;
    startX: number;
    startY: number;
  }>(null);
  function store(pos = position, hidden = !show) {
    save(
      image.current ? { image: image.current, ...pos, hidden } : undefined,
    ).catch(() => notify("บันทึกภาพอ้างอิงไม่ได้"));
  }
  function visibility() {
    toggle(!show);
    store(position, show);
  }
  function snapshot(el: HTMLImageElement | HTMLVideoElement) {
    loaded(true);
    if (media.url === image.current) return;
    const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth,
      h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
    if (!w || !h) return;
    try {
      const canvas = document.createElement("canvas"),
        scale = Math.min(1, 480 / Math.max(w, h));
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext("2d").drawImage(el, 0, 0, canvas.width, canvas.height);
      image.current = canvas.toDataURL("image/jpeg", 0.82);
      store();
    } catch {
      notify("เก็บภาพอ้างอิงไม่ได้");
    }
  }
  const [editingTime, setEditingTime] = useState(false),
    [refTime, stamp] = useState(0);
  function seekRef(t: number) {
    stamp(t);
    (ref.current as HTMLVideoElement).currentTime = t;
  }
  const [duration, setDuration] = useState(0),
    [ready, loaded] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    ref = useRef<HTMLVideoElement | HTMLImageElement>(null);
  useEffect(
    () => () => {
      if (media?.url.startsWith("blob:")) URL.revokeObjectURL(media.url);
    },
    [media],
  );
  const [matching, setMatching] = useState(false);
  const job = useRef<AbortController>(null);
  useEffect(
    () => () => {
      job.current?.abort();
    },
    [media, grade, refTime],
  );
  const [autoNodes, auto] = useState(true);
  const [pairs, setPairs] = useState<MatchPair[]>([]);
  const [picker, showPicker] = useState<{
    images: HTMLCanvasElement[];
    region: boolean;
  }>();
  const active = nodes(grade)[library.index];
  const score = active?.matchReport?.score;
  function openPick(region: boolean) {
    try {
      showPicker({
        images: [captureMatch(ref.current), captureMatch(frame())],
        region,
      });
    } catch {
      notify("อ่านภาพไม่ได้");
    }
  }
  async function saveLook(download: boolean) {
    try {
      const id = active.global.cm113;
      const group = id
        ? nodes(grade).filter((n) => n.global.cm113 === id)
        : [active];
      const passes = renderNodes({
        ...group[0],
        downstream: group.slice(1),
      }).map((n) => {
        const m = { ...n.global };
        for (let i = 0; i < m.cm200; i++) {
          const off = 201 + i * 100;
          if (library.time() < m["cm" + off]) break;
          for (let k = 13; k <= 99; k++) m["cm" + k] = m["cm" + (off + k - 12)];
          m.anchor0 = m.cm13;
        }
        return {
          ...filmDefaults,
          ...m,
          curves: n.curves,
          proCurves: Object.keys(m).some((k) => k.startsWith("proK") && m[k]),
        };
      });
      if (!passes.length) return notify("เปิดโหนดก่อนบันทึก");
      if (download)
        downloadCube("StudioBN-Match", passes[0], undefined, passes);
      else if (
        await library.saveLook(
          bakePixels(33, passes[0], undefined, passes),
          active.matchReport?.reference ?? image.current,
        )
      )
        notify("บันทึกพรีเซ็ตแล้ว");
    } catch {
      notify("บันทึกโทนสีไม่ได้");
    }
  }
  const [multi, setMulti] = useState(true);
  useEffect(() => {
    setPairs([]);
  }, [media, refTime]);
  const [batch, setBatch] = useState(false);
  const [ids, choose] = useState<string[]>([]);
  const [progress, report] = useState("");
  async function clip(id: string) {
    const row = await library.read(id);
    const g = row.videoRecovery ?? row.videoGrade ?? { global: {} };
    const cube = library.luts.find((l) => l.name === g.lutName);
    if (g.lutName && !cube) throw Error("lut");
    return { file: await library.load(id), grade: { ...g, cube } };
  }
  async function chooseSource(){
    const clips=library.editedClips;
    let selected=clips[0]?.id;
    const ok=await library.ask({
      title:"เลือกคลิปที่แต่งแล้ว",
      action:clips.length?"เริ่มจับคู่สี":"ตกลง",
      content:clips.length?<article className="matchSources">
        {clips.map((item,i)=><label key={item.id}>
          <input type="radio" name="matchSource" defaultChecked={i===0} onChange={()=>{selected=item.id}}/>
          <img loading="lazy" src={item.src} alt=""/>{item.name||"คลิป "+(i+1)}
        </label>)}
      </article>:<p>ยังไม่มีคลิปอื่นที่แต่งแล้วในคลัง</p>
    });
    if(ok&&selected)await match("clip",selected);
  }
  async function match(kind: "current" | "clip" | "batch" = "current", sourceId?:string) {
    if (job.current) return;
    if (
      kind === "batch" &&
      !(await library.ask({
        title: "จับคู่หลายคลิป",
        message:
          "เพิ่มโหนด Color Match และบันทึกให้ " +
          ids.length +
          " คลิปที่เลือก คลิปที่บันทึกแล้วจะคงอยู่หากหยุดกลางทาง",
        action: "จับคู่สี",
      }))
    )
      return;
    const run = (job.current = new AbortController()),
      signal = run.signal;
    setMatching(true);
    report("กำลังวิเคราะห์และจับคู่สี…");
    try {
      await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
      signal.throwIfAborted();
      frame();
      let target: Reference;
      if (kind === "clip") {
        const prev = await clip(sourceId!);
        [target] = await analyzeVideo(prev.file, signal, prev.grade);
      } else if (media.movie && multi) {
        [target] = await analyzeVideo(media.url, signal);
      } else target = media.analysis ?? still(captureMatch(ref.current));
      signal.throwIfAborted();
      if (kind === "batch") {
        const failed: string[] = [];
        for (const [i, id] of ids.entries()) {
          report("กำลังจับคู่ " + (i + 1) + " / " + ids.length);
          try {
            const item = await clip(id);
            const result = await fitVideo(
              item.file,
              item.grade,
              target,
              mode,
              signal,
              pairs,
            );
            signal.throwIfAborted();
            const expanded =
              autoNodes &&
              expandMatch(result.grade, result.grade.upstream.length);
            await library.save(id, expanded || result.grade, item.file, signal);
          } catch {
            signal.throwIfAborted();
            failed.push(id);
          }
        }
        choose(failed);
        setBatch(!!failed.length);
        notify(
          "บันทึกแล้ว " +
            (ids.length - failed.length) +
            " / " +
            ids.length +
            " คลิป" +
            (failed.length ? " · เลือกคลิปที่ไม่สำเร็จไว้แล้ว" : ""),
        );
      } else {
        const result = await fitVideo(
          library.file,
          grade,
          target,
          mode,
          signal,
          kind === "clip" ? [] : pairs,
          true,
        );

        signal.throwIfAborted();
        if (kind === "clip") {
          setDuration(0);
          toggle(true);
          setMedia({
            url: target.best.toDataURL("image/jpeg", 0.82),
            movie: false,
            analysis: target,
          });
        }
        const expanded =
          autoNodes && expandMatch(result.grade, result.grade.upstream.length);
        apply(expanded || result.grade);
        notify(
          "จับคู่สีแล้ว · " +
            result.count +
            " ฉาก" +
            (autoNodes && !expanded ? " · พื้นที่ไม่พอ จึงรวมเป็นโหนดเดียว" : ""),
        );
      }
    } catch (e) {
      if (!signal.aborted)
        notify(
          e.message === "full"
            ? "โหนดเต็มแล้ว กรุณาลบโหนดก่อนจับคู่สี"
            : "วิเคราะห์ไม่ได้ กรุณาตรวจสอบคลิปและภาพอ้างอิง",
        );
    } finally {
      job.current = null;
      setMatching(false);
    }
  }
  const error = () => {
    setMedia(undefined);
    notify("เปิดไฟล์อ้างอิงไม่ได้");
  };
  const revealMode = React.useCallback((el: HTMLButtonElement | null) => {
    const row = el?.parentElement;
    if (
      row &&
      (el.offsetLeft < row.scrollLeft ||
        el.offsetLeft + el.offsetWidth > row.scrollLeft + row.clientWidth)
    )
      row.scrollLeft = el.offsetLeft + (el.offsetWidth - row.clientWidth) / 2;
  }, []);
  const controls = (
    <>
      <div className="effectTabs toolSegments matchModes" role="tablist" aria-label="โหมดจับคู่สี">
        {modes.map((name, index) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={mode === index}
            tabIndex={mode === index ? 0 : -1}
            disabled={matching}
            ref={mode === index ? revealMode : undefined}
            onClick={() => {
              if (index !== mode) selectMode(index);
            }}
            onKeyDown={(e) => {
              const next = {
                Home: 0,
                End: modes.length - 1,
                ArrowLeft: (index + modes.length - 1) % modes.length,
                ArrowRight: (index + 1) % modes.length,
              }[e.key];
              if (next == null) return;
              e.preventDefault();
              (
                e.currentTarget.parentElement.children[
                  next
                ] as HTMLButtonElement
              ).focus();
              if (next !== mode) selectMode(next);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="matchTools">
        <input
          hidden
          ref={input}
          type="file"
          aria-label="เลือกไฟล์อ้างอิง"
          accept="image/*,video/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            e.target.value = "";

            const movie =
              file.type.startsWith("video/") ||
              /\.(mov|mp4|m4v|webm)$/i.test(file.name);
            loaded(false);
            setMulti(true);
            toggle(true);

            setDuration(0);
            setMedia({
              movie,
              url: movie ? videoURL(file) : URL.createObjectURL(file),
            });
          }}
        />
        <button disabled={matching} onClick={() => input.current.click()}>
          <Images />
          {media ? "เปลี่ยนภาพ" : "ภาพอ้างอิง"}
        </button>
        <button disabled={matching} onClick={chooseSource}><Film/>จับคู่กับคลิป</button>
      </div>
      {media&&<div className="matchRun">
                <button
                  disabled={!ready||matching||pairs.length >= 10}
                  onClick={() => openPick(false)}
                >
                  <Pipette /> จับคู่จุด
                </button>
                <button
                  disabled={!ready||matching||pairs.length >= 10}
                  onClick={() => openPick(true)}
                >
                  <Scan /> จับคู่พื้นที่
                </button>
        <button disabled={!ready||matching} onClick={()=>match()}><Palette/>จับคู่สี</button>
      </div>}
      <div className="videoMatchActions">
        {!matching && (
          <>
            {(media || library.editedClips.length>0) && (
              <label>
                <input
                  type="checkbox"
                  checked={autoNodes}
                  onChange={(e) => auto(e.target.checked)}
                />{" "}
                สร้าง 6 โหนดอัตโนมัติ
              </label>
            )}
            {media && ready && (
              <>
                {picker && (
                  <MatchPicker
                    {...picker}
                    close={(pair) => {
                      if (pair) setPairs([...pairs, pair]);
                      showPicker(undefined);
                    }}
                  />
                )}
                {pairs.map((pair, i) => (
                  <div key={i} className="pairRow">
                    {pair.region ? "พื้นที่" : "จุด"} {i + 1}
                    <i style={{ background: swatch(pair.target) }} />←
                    <i style={{ background: swatch(pair.source) }} />
                    <input
                      type="range"
                      min="0"
                      max="100"
                      aria-label={"น้ำหนักคู่ " + (i + 1)}
                      value={pair.weight}
                      onChange={(e) =>
                        setPairs(
                          pairs.map((v, j) =>
                            i === j ? { ...v, weight: +e.target.value } : v,
                          ),
                        )
                      }
                    />
                    {pair.weight}%
                    <button
                      aria-label={"ลบคู่ " + (i + 1)}
                      onClick={() => setPairs(pairs.filter((_, j) => i !== j))}
                    >
                      <X />
                    </button>
                  </div>
                ))}
                {pairs.length > 0 && <small>กดจับคู่สีเพื่อใช้น้ำหนักใหม่</small>}
              </>
            )}
            {media?.movie && (
              <label>
                <input
                  type="checkbox"
                  checked={multi}
                  onChange={(e) => setMulti(e.target.checked)}
                />{" "}
                วิเคราะห์หลายเฟรมจาก REF
              </label>
            )}
            {media && ready && library.items.length > 0 && (
              <button aria-expanded={batch} onClick={() => setBatch(!batch)}>
                เลือกหลายคลิป
              </button>
            )}
            {batch && media && ready && (
              <>
                <div className="matchClipRow">
                  {library.items.map((p, i) => (
                    <button
                      key={p.id}
                      aria-label={p.name || "คลิป " + (i + 1)}
                      aria-pressed={ids.includes(p.id)}
                      onClick={() =>
                        choose((old) =>
                          old.includes(p.id)
                            ? old.filter((id) => id !== p.id)
                            : [...old, p.id],
                        )
                      }
                    >
                      <img src={p.src} alt="" />
                    </button>
                  ))}
                </div>
                <button disabled={!ids.length} onClick={() => match("batch")}>
                  จับคู่และบันทึก {ids.length} คลิป
                </button>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
  const outputs=active?.global.cm12===2&&(
    <div className="videoMatchActions matchOutputs">

                {score && (
                  <details>
                    <summary>Overall Match · {score.overall}%</summary>
                    แสง {score.light}% · สี {score.color}% · คอนทราสต์{" "}
                    {score.contrast}% · ผิว{" "}
                    {score.skin == null ? "ข้อมูลไม่พอ" : score.skin + "%"}
                    <div>
                      ความใกล้เคียงทางสถิติของเฟรมตัวแทนฉากแรกกับ REF ณ ตอนจับคู่
                      ไม่ยืนยันความเหมือนทางสายตา
                    </div>
                  </details>
                )}
                {!active.global.cm112 && (
                  <button
                    disabled={active.locked}
                    onClick={() => {
                      const next = expandMatch(grade, library.index);
                      if (next) apply(next);
                      else notify("ต้องมีพื้นที่ว่างอีก 5 โหนด");
                    }}
                  >
                    แยกเป็น 6 โหนด
                  </button>
                )}
                <button onClick={() => saveLook(false)}>บันทึกพรีเซ็ต Match</button>
                <button onClick={() => saveLook(true)}>
                  ส่งออก Match .cube
                </button>
                {!!active.global.cm200 && <small>บันทึกโทนของฉากที่กำลังดู</small>}

    </div>
  );
  const visibilityButton = media && (
    <button
      className="outline resetSection"
      aria-label={show ? "ซ่อนภาพอ้างอิง" : "แสดงภาพอ้างอิง"}
      onClick={visibility}
    >
      {show ? <EyeOff /> : <Eye />}
    </button>
  );
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  function point(e: React.PointerEvent, d: typeof drag.current) {
    return {
      x: clamp(d.startX + (e.clientX - d.x) / d.w),
      y: clamp(d.startY + (e.clientY - d.y) / d.h),
    };
  }
  const overlay = media && (
    <div
      key={media.url}
      className="gradeReference"
      style={{
        left: position.x * 100 + "%",
        top: position.y * 100 + "%",
        transform:
          "translate(" + -100 * position.x + "%," + -100 * position.y + "%)",
      }}
      hidden={!show}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (
          !e.isPrimary ||
          (e.target as Element).closest("button,input,output")
        )
          return;
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          w: Math.max(1, el.parentElement.clientWidth - el.offsetWidth),
          h: Math.max(1, el.parentElement.clientHeight - el.offsetHeight),
          startX: position.x,
          startY: position.y,
        };
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        const pos = point(e, d);
        // Move the overlay without rerendering the entire video editor.
        e.currentTarget.style.translate = `${(pos.x - d.startX) * d.w}px ${(pos.y - d.startY) * d.h}px`;
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        if (drag.current?.id !== e.pointerId) return;
        e.currentTarget.style.translate = "";
        if (e.clientX === drag.current.x && e.clientY === drag.current.y) {
          drag.current = undefined;
          return;
        }
        const pos = point(e, drag.current);
        drag.current = undefined;
        for (const k of ["x", "y"])
          pos[k] = pos[k] < 0.05 ? 0 : pos[k] > 0.95 ? 1 : pos[k];
        move(pos);
        store(pos);
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        e.currentTarget.style.translate = "";
        drag.current = undefined;
      }}
    >
      {media.movie ? (
        <video
          ref={(el) => {
            ref.current = el;
          }}
          muted
          playsInline
          preload="auto"
          src={media.url}
          onLoadedData={(e) => {
            stamp(0);
            setDuration(e.currentTarget.duration);
            snapshot(e.currentTarget);
          }}
          onSeeking={() => loaded(false)}
          onSeeked={(e) => snapshot(e.currentTarget)}
          onError={error}
        />
      ) : (
        <img
          alt="ภาพอ้างอิง"
          src={media.url}
          ref={(el) => {
            ref.current = el;
          }}
          draggable={false}
          onLoad={(e) => snapshot(e.currentTarget)}
          onError={error}
        />
      )}
      {duration > 0 && Number.isFinite(duration) && (
        <>
          <input
            type="range"
            aria-label="เฟรมอ้างอิง"
            min={0}
            max={Math.max(0, duration - 0.001)}
            step="0.01"
            value={refTime}
            onChange={(e) => seekRef(+e.target.value)}
            onDoubleClick={() => seekRef(0)}
          />
          <output
            role="button"
            data-number=""
            tabIndex={0}
            aria-label="พิมพ์เวลาเฟรมอ้างอิง"
            onClick={() => setEditingTime(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setEditingTime(true);
            }}
          >
            {refTime.toFixed(2)} s
          </output>
          {editingTime && (
            <ValueEditor
              label="เฟรมอ้างอิง (วินาที)"
              min={0}
              max={Math.floor(duration * 100) / 100}
              step={0.01}
              value={refTime}
              set={seekRef}
              reset={() => seekRef(0)}
              end={() => {}}
              close={() => setEditingTime(false)}
            />
          )}
        </>
      )}
      <button aria-label="ซ่อนมินิเรฟ" onClick={visibility}>
        <EyeOff size={16} />
      </button>
      <button
        aria-label="ปิดภาพอ้างอิง"
        onClick={() => {
          image.current = undefined;
          store();
          setMedia(undefined);
          move({ x: 0, y: 0 });
        }}
      >
        <X size={16} />
      </button>
    </div>
  );
  function restoreReference(data:typeof saved){
    if(image.current===data?.image && !media?.movie)return;
    image.current=data?.image;
    loaded(false);
    stamp(0);
    move({x:data?.x??0,y:data?.y??0});
    toggle(!data?.hidden);
    setMedia(data?.image?{url:data.image,movie:false}:undefined);
    save(data).catch(()=>notify("บันทึกภาพอ้างอิงไม่ได้"));
  }
  return { outputs, matching, progress, cancelMatch:()=>job.current?.abort(), controls, overlay, visibilityButton, restoreReference,
    snapshotRef:()=>image.current?{image:image.current,...position,hidden:!show}:undefined };
}
export function Monitor({ video, stats }) {
  const out = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    let start = performance.now(),
      last = stats.current.frames,
      cost = stats.current.ms;
    const update = () => {
      const v = video.current;
      if (!v || !out.current) return;
      const now = performance.now(),
        n = stats.current.frames - last;
      const q = v.getVideoPlaybackQuality?.();
      out.current.textContent =
        (v.paused ? "หยุด" : Math.round((1000 * n) / (now - start)) + " fps") +
        " · " +
        (n ? ((stats.current.ms - cost) / n).toFixed(1) : "–") +
        " ms" +
        (q ? " · ตก " + q.droppedVideoFrames : "");
      last = stats.current.frames;
      cost = stats.current.ms;
      start = now;
    };
    const timer = setInterval(update, 750);
    return () => clearInterval(timer);
  }, []);
  return (
    <output ref={out} className="renderMonitor" aria-label="ประสิทธิภาพพรีวิว">
      กำลังวัด…
    </output>
  );
}
