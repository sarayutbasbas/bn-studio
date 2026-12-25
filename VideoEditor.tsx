import { MotionSettings } from "./MotionSettings";
import { advancedDefaults } from "./stabilization/settings.js";
import {GradeReferences,prepareRefs,defaults as defaultDirection} from "./GradeReferences";
import {copyVideo,pasteVideo} from "./videoClipboard";
import {matchDefaults} from "./colorMatch";
import { videoMemory } from "./videoMemory";
import { videoSurface } from "./videoSurface";
import { useToolOrder, UXActions } from "./EditorUX";
import {
  profiles,
  lastExport,
  rememberExport,
  autoMbps,
  estimateBytes,
  type Profile,
} from "./exportProfiles";
import { AdvancedColor, useColorGlass, samplingGrade } from "./AdvancedColor";
import { ArrowRightLeft } from "lucide-react";
import { idleVideo } from "./idleVideo";
import { filmDefaults } from "./filmSettings";
import { recoveryQueue } from "./videoRecovery";
import { Monitor, useReference } from "./VideoReference";
import { Fades, captureFrame } from "./VideoExtras";
import { nodes, selectNode } from "./gradeStack";
import { Camera, Palette, Eye, EyeOff, SlidersHorizontal, Shield } from "lucide-react";
import { timing } from "./videoTiming";
import { exportGradeCube, Scope, scopes, LutPanel, Keys } from "./VideoStudio";
import { atTime } from "./videoKeys";
import { Monitor as MacIcon, Activity } from "lucide-react";
import type { Tone } from "./cinematicTones";
import { cinematic, filmBase, shotFrames } from "./videoAI";
import ExportSheet, {
  ExportResult,
  FrameControls,
  LiveFrame,
  defaultFrame,
} from "./ExportSheet";
import { frameImage, videoLayout } from "./frames";
import { previewQuality } from "./stabilization/preview.js";
import { VideoPresets, videoLook } from "./VideoPresets";
import { PhotoDetails } from "./PhotoDetails";
import { VideoNodes } from "./VideoNodes";
import { renderNodes } from "./gradeStack";
import { Layers, Blend, Volume2, VolumeX } from "lucide-react";
import { defaults as motionDefaults } from "./stabilization/settings.js";
import { EffectPanel, videoEffectKeys as effectKeys } from "./EffectPanel";
import { ResetButton } from "./ResetButton";
import { hues, MixerRow, ZoneBar, zoneNames, WheelMarker } from "./ColorPanels";
import { CopySheet, pasteSettings } from "./CopySheet";
import { ColorActions } from "./ColorActions";
import { pullPreviewLayer } from "./Sheets";
import { usePhotoGestures } from "./PhotoGestures";
import { CurvePanel } from "./CurvePanel";
import { ExportInfo } from "./ExportInfo";
import { AIProgress } from "./AIProgress";
import { VideoTrim, timeline, lengthOf, type Span } from "./VideoTrim";
import { selectRanges } from "./stabilization/trim.js";
import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Scan,
  Save,
  Copy,
  ClipboardPaste,
  Trash2,
  Info,
  Ellipsis,
  Settings,
  Square,
  SplitSquareHorizontal,
  ChevronsLeftRight,
  ChevronLeft,
  Crop,
  ChartSpline,
  Undo2,
  Redo2,
  Share,
  Download,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Thermometer,
  Focus,
  Check,
  X,
} from "lucide-react";
import { light, colors } from "./adjustmentControls";
import { useScrollEdges } from "./SecondaryTabs";
import { SliderActivity, ThumbRange } from "./MaskInput";
import {
  clock,
  clipGain,
  videoURL,
  videoCover,
  dimensions,
  pipeline,
  gradeEdited,
  cropSettings,
  type Grade,
} from "./videoGrade";
import { format } from "./PhotoStorage";
import { bounds } from "./geometry";
import { defaults, renderer } from "./engine";
import { shapeDefaults } from "./cropShape";
import { CollageCrop } from "./CollageCrop";
import "./collage.css";
import "./video.css";
function VideoTabs({ children, tab }) {
  const row = useScrollEdges<HTMLElement>();
  React.useLayoutEffect(() => {
    const el = row.current;
    const selected = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!selected) return;
    const box = selected.getBoundingClientRect(),
      area = el.getBoundingClientRect();
    const delta =
      Math.min(0, box.left - area.left - 6) ||
      Math.max(0, box.right - area.right + 6);
    if (delta) el.scrollLeft += delta;
  }, [tab]);
  return (
    <nav ref={row} className="veTabs secondaryTabs" aria-label="เครื่องมือวิดีโอ">
      {children}
    </nav>
  );
}
function StableCamera() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 7Q0 12 2 17M22 7Q24 12 22 17" />
      <rect x="5" y="6" width="14" height="12" rx="3" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
const tabs = [
  "แสง",
  "สี",
  "เอฟเฟค",
  "มิกซ์สี",
  "เกลี่ยสี",
  "ครอป",
  "กันสั่น",
  "พรีเซ็ต",
  "เสียง",
  "โหนดสี",
  "คีย์เฟรม",
  "สโคป",
  "Color Match",
  "แปลงสี",
  "เลือกสี HSL",
  "เคิร์ฟสี",
];
function slideCompare(
  e: React.PointerEvent<HTMLDivElement>,
  vertical: boolean,
) {
  const node = e.currentTarget,
    rect = node.getBoundingClientRect();
  const value = Math.min(
    100,
    Math.max(
      0,
      vertical
        ? (100 * (e.clientY - rect.top)) / rect.height
        : (100 * (e.clientX - rect.left)) / rect.width,
    ),
  );
  node.style.setProperty("--split", value + "%");
  node.querySelector("input").value = String(value);
}
const neutral = (field: string) => filmDefaults[field] ?? defaults[field] ?? 0;
// Progress updates should only render the meter, not the timeline and tool panels.
function ExportMeter({meter,label,cancel}:{
  meter:React.MutableRefObject<(n:number)=>void>;
  label:string;
  cancel:()=>void;
}){
  const [value,setValue]=useState(0);
  React.useLayoutEffect(()=>{
    meter.current=setValue;
    return ()=>{meter.current=()=>{};};
  },[meter]);
  return <AIProgress kind="process" label={label} measured={value} cancel={cancel}/>;
}
export function VideoEditor({
  matchLibrary,
  pendingImport,
  luts,
  importCube,
  photo,
  file,
  save,
  nodePresets,
  saveSnapshots,
  saveReference,
  checkpoint,
  close,
  neighbor,
  navigate,
  onCover,
  ask,
  copied,
  copy,
  savePreset,
  presetLibrary,
  switching,
  remove,
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [snapshots, remember] = useState(photo.nodeSnapshots ?? []);
  // Legacy clips open as a single editable node. Geometry stays clip-wide.
  const [initial] = useState<Grade>(() => ({
    keys: photo.videoGrade?.keys,
    lutName: photo.videoGrade?.lutName,
    lutAmount: photo.videoGrade?.lutAmount,
    cube: luts.find((l) => l.name === photo.videoGrade?.lutName),
    locked: photo.videoGrade?.locked,
    upstream: photo.videoGrade?.upstream,
    downstream: photo.videoGrade?.downstream,
    name: photo.videoGrade?.name,
    matchReport:photo.videoGrade?.matchReport,
    disabled: photo.videoGrade?.disabled,
    preset: photo.videoGrade?.preset,
    crop: photo.videoGrade?.crop,
    trim: photo.videoGrade?.trim,
    speed: photo.videoGrade?.speed,
    fadeIn: photo.videoGrade?.fadeIn,
    fadeOut: photo.videoGrade?.fadeOut,
    volume: photo.videoGrade?.volume,
    muted: photo.videoGrade?.muted,
    stabilization: photo.videoGrade?.stabilization,
    curves: photo.videoGrade?.curves,
    global: photo.videoGrade?.global ?? {},
  }));
  const [presetFrame, frameForPreset] = useState<HTMLCanvasElement | null>(
    null,
  );
  const [previewGrade, preview] = useState<Grade | null>(null);
  const importDone = useRef(pendingImport).current;
  const [filmReady, setFilmReady] = useState(false);
  const [loading, loadingMedia] = useState(switching ? "กำลังเปิดวิดีโอ" : "");
  const [stored, commit] = useState<Grade>(() =>
    photo.videoRecovery
      ? {
          ...photo.videoRecovery,
          cube: luts.find((l) => l.name === photo.videoRecovery.lutName),
        }
      : initial,
  );

  const [monitor, watch] = useState(false);
  const stats = useRef({ frames: 0, ms: 0 });
  const g = previewGrade ?? stored;
  const stack = nodes(g);
  const matchIndex =
    g.global.anchor0 != null
      ? (g.upstream?.length ?? 0)
      : stack.reduce((last, n, i) => (n.global.anchor0 != null ? i : last), -1);
  const matchValues = stack[matchIndex]?.global;
  function editMatch(changes?: Record<string, number>) {
    set((old) => {
      const list = nodes(old),
        node = list[matchIndex];
      if (node?.global.anchor0 == null) return old;
      if(node.global.cm113){
        const edited=list.flatMap(n=>{
          if(n.global.cm113!==node.global.cm113)return [n];
          if(changes)return [{...n,global:{...n.global,...changes}}];
          const global=Object.fromEntries(Object.entries(n.global).filter(([k])=>!/^(cm\d+|anchor0|match\w+)$/.test(k)));
          return n.curves||Object.keys(global).some(k=>k!=="nodeOpacity")?[{...n,global,matchReport:undefined}]:[];
        });
        if(!edited.length)edited.push({global:{}});
        return selectNode(old,edited,Math.min(matchIndex,edited.length-1));
      }
      const global = { ...node.global };
      if (changes) Object.assign(global, changes);
      else
        for (const key of Object.keys(global))
          if (
            /^(anchor[012]|cm\d+|matchStrength|matchLight|matchColor)$/.test(
              key,
            )
          )
            delete global[key];
      list[matchIndex] = { ...node, global,matchReport:changes?node.matchReport:undefined };
      let selected = old.upstream?.length ?? 0;
      if (
        !changes &&
        !node.curves &&
        !Object.keys(global).some((k) => k !== "nodeOpacity")
      ) {
        if (list.length === 1) list[0] = { global: {} };
        else {
          list.splice(matchIndex, 1);
          if (selected > matchIndex || selected === list.length) selected--;
        }
      }
      return selectNode(old, list, selected);
    });
  }
  function finishPreset(ok: boolean, next?: Grade) {
    preview(null);
    frameForPreset(null);
    if (ok && next && next !== stored) {
      current.current = stored;
      group.current = false;
      set(() => next);
    }
  }
  const handoff = typeof switching === "object" ? switching : null;
  const ids = [7, 0, 1, 9, 12, 2, 5, 6, 8, 13, 11];
  const toolkit = useToolOrder("video", ids, tabs);
  const [vertical, axis] = useState(false),
    [cinema, full] = useState(false);
  const [tab, choose] = useState<number>(() => {
      try {
        const last = Number(
          localStorage.getItem("StudioBN.video.tab." + photo.id),
        );
        if (ids.includes(last) && last !== 5 && last !== 7) return last;
      } catch {}
      return 0;
    }),
    [mix, selectMix] = useState(0),
    [zone, selectZone] = useState(0);
  useEffect(() => {
    if (!ids.includes(tab) || tab === 5 || tab === 7) return;
    try {
      localStorage.setItem("StudioBN.video.tab." + photo.id, String(tab));
    } catch {}
  }, [tab, photo.id]);
  const [picking, startPicking] = useState(false);
  const pickRef = useRef<Grade | null>(null);
  const [maskVisible, setMaskVisible] = useState(false);
  const maskActive =
    maskVisible && tab === 14 && !!g.global.proPicked && !picking;
  pickRef.current = React.useMemo(() => {
    if (tab !== 14 || (!picking && !maskActive)) return null;
    const view = samplingGrade(g);
    if (maskActive) view.global.proMaskPreview = 1;
    return view;
  }, [picking, maskActive, g, tab]);
  const glass = useColorGlass(
    picking && tab === 14,
    () =>
      video.current.style.opacity === "1"
        ? video.current
        : stableView.current.hidden
          ? canvas.current
          : stableView.current.querySelector("canvas"),
    (color) => {
      startPicking(false);
      patch(color);
    },
    () => message("อ่านสีไม่ได้ กรุณาเลือกเฟรมใหม่"),
  );
  useEffect(() => {
    if (tab !== 14) {
      startPicking(false);
      setMaskVisible(false);
    }
  }, [tab]);
  const advanced = Object.keys(g.global).filter((k) =>
    /^pro(Input|Gamut|Output|Range)$/.test(k),
  );
  const [menu, showMenu] = useState(""),
    [compare, split] = useState(false);
  const original = useRef<HTMLCanvasElement | null>(null),
    held = useRef(false);
  const compareDraw = useRef<ReturnType<typeof renderer> | null>(null);
  const shaped = !!g.crop && [...Object.keys(shapeDefaults), "distortion"].some(k => g.crop[k]);
  const bindOriginal = React.useCallback((node: HTMLCanvasElement | null) => {
    compareDraw.current?.dispose();
    compareDraw.current = null;
    original.current = node;
  }, []);
  const [before, showBefore] = useState(false);
  const [notice, message] = useState(
    photo.videoRecovery ? "กู้คืนงานวิดีโอแล้ว · ย้อนกลับเพื่อดูฉบับล่าสุดที่บันทึก" : "",
  );
  useEffect(() => {
    if (notice) {
      const id = setTimeout(() => message(""), 2100);
      return () => clearTimeout(id);
    }
  }, [notice]);
  const [curveMode, curveOpen] = useState(false),
    [channel, C] = useState(0);
  const [playing, play] = useState(false),
    [time, seek] = useState(0),
    [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    importDone?.catch(() => {
      if (active) fail("บันทึกลงคลังไม่ได้ โปรดส่งออกก่อนปิดคลิป");
    });
    return () => {
      active = false;
    };
  }, [importDone]);
  const [borderSettings, setBorder] = useState(defaultFrame);
  const border = { ...borderSettings, cropRatio: g.crop?.ratio };
  const [borderPreview, showBorder] = useState("");
  const [exportPage, page] = useState("home");
  const home = exportPage === "home";
  const [pendingMatchMode, chooseMatchMode] = useState(0);
  const matchMode = matchValues ? matchValues.cm105 ?? 0 : pendingMatchMode;
  const [matchSection, setMatchSection] = useState(0);
  const matchGroups = [
    { label: "พื้นฐาน", icon: SlidersHorizontal, fields: [
      ["matchStrength", "ความเข้ม Color Match"],
      ...(matchMode !== 4 ? [["matchLight", "จับคู่แสง"]] : []),
      ...(matchMode !== 5 ? [["matchColor", "จับคู่สี"]] : []),
    ] },
    { label: "แสง", icon: Sun, fields: matchMode === 4 ? [] : [
      ["cm106", "จับคู่คอนทราสต์"], ["cm109", "จับคู่เงา"],
      ["cm110", "จับคู่โทนกลาง"], ["cm111", "จับคู่ไฮไลต์"],
    ] },
    { label: "สี", icon: Palette, fields: matchMode === 5 ? [] : [
      ["cm107", "จับคู่ความอิ่มสี"], ["cm108", "จับคู่สมดุลสีขาว"],
    ] },
    { label: "ปกป้อง", icon: Shield, fields: !matchValues?.cm100 || matchMode === 2 ? [] : [
      ...(matchMode !== 5 ? [["cm101", "ปกป้องสีผิว"], ["cm102", "ปกป้องสีขาว"]] : []),
      ...(matchMode !== 4 ? [["cm103", "ปกป้องไฮไลต์"], ["cm104", "ปกป้องเงา"]] : []),
    ] },
  ];
  const activeMatchGroup = matchGroups[matchSection].fields.length ? matchSection : 0;
  const reference = useReference(
    photo.videoReference,
    saveReference,
    stored,
    () => {
      const v = video.current;
      v.pause();
      return v.style.opacity === "1"
        ? v
        : stableView.current.hidden
          ? canvas.current
          : (stableView.current.firstChild as HTMLCanvasElement);
    },
    (next) => {
      group.current = false;
      setMatchSection(0);
      set(() => next);
    },
    message,
    matchMode,
    (mode) => {
      setMatchSection(0);
      if (!matchValues) return chooseMatchMode(mode);
      group.current = false;
      editMatch({cm105:mode});
    },
    {...matchLibrary,file,luts,ask,index:matchIndex,time:()=>video.current.currentTime},
  );
  function capturePreview() {
    const v = video.current;
    const source =
      v.style.opacity === "1"
        ? v
        : stableView.current.hidden
          ? canvas.current
          : (stableView.current.firstChild as HTMLCanvasElement);
    const thumb = document.createElement("canvas");
    const scale = 720 / Math.max(cw, ch);
    thumb.width = Math.max(1, Math.round(cw * scale));
    thumb.height = Math.max(1, Math.round(ch * scale));
    thumb
      .getContext("2d", videoSurface)
      .drawImage(source, 0, 0, thumb.width, thumb.height);
    showBorder(thumb.toDataURL("image/jpeg", 0.9));
  }
  const sourceRate = (file.size * 8) / photo.duration / 1e6;
  const [hd, setHD] = useState(false);
  const [mode, scope] = useState(0),
    [pin, pinScope] = useState(false);
  const [still, setStill] = useState<Awaited<
    ReturnType<typeof captureFrame>
  > | null>(null);
  const captureJob = useRef<AbortController | null>(null);
  useEffect(() => () => still?.bitmap.close(), [still]);
  async function grab() {
    if (captureJob.current) return;
    const task = (captureJob.current = new AbortController());
    loadingMedia("กำลังจับเฟรม");
    try {
      const shot = await captureFrame({
        file,
        g,
        video,
        photo,
        cw,
        ch,
        signal: task.signal,
      });
      if (task.signal.aborted) shot.bitmap.close();
      else setStill(shot);
    } catch (e) {
      if (!task.signal.aborted) message(e.message);
    } finally {
      captureJob.current = null;
      loadingMedia("");
    }
  }
  async function loadStill(pic, preview, frame) {
    const { bitmap, ratio } = pic;
    const scale = preview
      ? Math.min(1, 900 / Math.max(bitmap.width, bitmap.height))
      : 1;
    const source = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    );
    source
      .getContext("2d", videoSurface)
      .drawImage(bitmap, 0, 0, source.width, source.height);
    const out = frameImage(source, { ...frame, cropRatio: ratio });
    return out.convertToBlob({
      type: frame.type,
      quality: frame.quality / 100,
    });
  }

  const high = useRef(false);
  const [prefs] = useState(lastExport);
  const [profile, setProfile] = useState(prefs.profile);
  const [hevc, setHevc] = useState(prefs.hevc),
    [supportsHEVC, support] = useState(false);
  function applyProfile(id: Profile) {
    const x = profiles[id];
    setProfile(id);
    resolution(x.short);
    rate(x.rate);
    setFps(x.fps);
    container(false);
    setHevc(false);
    setTargetMB("");
    smartMode(id === "original");
  }
  const [sheet, options] = useState(false),
    [short, resolution] = useState(prefs.short),
    [mbps, rate] = useState(prefs.rate),
    [targetMB, setTargetMB] = useState(""),
    [webm, container] = useState(prefs.webm);
  const [smart, smartMode] = useState(prefs.smart);
  const [keepInfo, setKeepInfo] = useState(prefs.keep),
    [fps, setFps] = useState(prefs.fps);
  const exportMeter=useRef<(n:number)=>void>(()=>{});
  useEffect(()=>{
    if(!sheet)return;
    let closed=false, release:(()=>void)|undefined;
    void import("./videoExport").catch(()=>{});
    const timer=setTimeout(()=>void import("./videoBake").then(m=>{
      if(!closed && !cancel.current)release=m.warmGrade(g);
    }).catch(()=>{}),150);
    return ()=>{closed=true; clearTimeout(timer); release?.()};
  },[sheet,g]);
  const [progress, tick] = useState<number | null>(null),
    [result, ready] = useState<{
      file: File;
      frames: number;
      stats: import("./videoFastExport").ExportStats;
      duration: number;
    } | null>(null);
  const cancel = useRef<AbortController | null>(null),
    [saving, savingNow] = useState(false);
  const zoomLabel = useRef<HTMLOutputElement>(null);
  const frameRate = useRef(30);
  const stableView = useRef<HTMLDivElement>(null);
  function reflectZoom(scale: number, transform: string) {
    const label = zoomLabel.current;
    if (!label) return;
    label.hidden = scale <= 1;
    const value = Math.round(scale * 100) + "%";
    if (label.textContent !== value) label.textContent = value;
    video.current.style.transform = transform;
    stableView.current.style.transform = transform;
  }
  const adjusting = useRef(false);
  const sliderActivity = React.useCallback((active: boolean) => {
    if (active) setMaskVisible(false);
    adjusting.current = active;
    if (!active) redraw.current();
  }, []);
  const redraw = useRef<(immediate?: boolean) => void>(() => {}),
    current = useRef(g);
  current.current = g;
  const [freeze, showCrop] = useState<HTMLCanvasElement | null>(null);
  const source = useRef<() => HTMLCanvasElement>(null);
  const reclaim = useRef(() => {});
  const [analysis, report] = useState<number | null>(null),
    analysisJob = useRef<AbortController | null>(null);
  const past = useRef<Grade[]>(photo.videoRecovery ? [initial] : []),
    future = useRef<Grade[]>([]),
    group = useRef(false);
  const recovery = useRef<ReturnType<typeof recoveryQueue<Grade>>>(null);
  React.useLayoutEffect(() => {
    const queue = (recovery.current = recoveryQueue<Grade>(
      stored,
      async (value) => {
        const { cube, ...data } = value;
        await checkpoint(value === initial ? undefined : data);
      },
      () => message("บันทึกข้อมูลกู้คืนไม่ได้ กำลังลองอีกครั้ง โปรดตรวจพื้นที่ว่าง"),
    ));
    function hidden() {
      if (document.hidden) void queue.flush();
    }
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", queue.flush);
    return () => {
      window.removeEventListener("pagehide", queue.flush);
      document.removeEventListener("visibilitychange", hidden);
      queue.dispose();
    };
  }, []);
  React.useLayoutEffect(() => {
    recovery.current.change(stored);
  }, [stored]);
  async function persist() {
    if (importDone) await importDone;
    await recovery.current.settle(stored);
    if (stored !== initial || photo.videoRecovery) {
      try {
        await save(stored, video.current);
      } catch (e) {
        const { cube, ...data } = stored;
        await checkpoint(data).catch(() => {});
        throw e;
      }
    } else if (past.current.length || future.current.length)
      await checkpoint(undefined);
  }
  function set(update: (old: Grade) => Grade, changingLock = false) {
    const old = current.current,
      next = update(old);
    if (next === old) return;
    if (!changingLock) {
      const after = nodes(next);
      if (
        nodes(old).some(
          (n, i) =>
            n.locked &&
            (after[i]?.global !== n.global ||
              !after[i].locked ||
              after[i].name !== n.name ||
              after[i].disabled !== n.disabled ||
              after[i].curves !== n.curves ||
              after[i].preset !== n.preset),
        )
      ) {
        message("ปลดล็อกโหนดก่อนแก้ไขหรือเปลี่ยนลำดับ");
        return;
      }
    }
    if (!group.current) {
      past.current.push(old);
      if (past.current.length > 60) past.current.shift();
    }
    group.current = true;
    future.current = [];
    commit((current.current = next));
  }
  const pastedRefs=useRef(new WeakMap<Grade,ReturnType<typeof reference.snapshotRef>>());
  function history(redo = false) {
    const [from, to] = redo ? [future, past] : [past, future];
    const next = from.current.pop();
    if (next) {
      to.current.push(g);
      if(pastedRefs.current.has(next))reference.restoreReference(pastedRefs.current.get(next));
      commit((current.current = next));
    }
  }
  const needle = useRef<HTMLDivElement>(null);
  const [draft, select] = useState<Span | null>(null);
  const saved = React.useMemo(
    () =>
      g.trim?.ranges ?? [
        { from: g.trim?.start ?? 0, to: g.trim?.end ?? photo.duration },
      ],
    [g.trim, photo.duration],
  );
  // Reopen the original head and tail, retaining gaps from older multi-cut edits.
  const expandedRanges = React.useMemo(
    () =>
      saved.map((r, i) => ({
        from: i === 0 ? 0 : r.from,
        to: i === saved.length - 1 ? photo.duration : r.to,
      })),
    [saved, photo.duration],
  );
  const visibleRanges = draft ? expandedRanges : saved;
  const track = React.useMemo(() => timeline(visibleRanges), [visibleRanges]);
  const stripTime = useRef(track);
  stripTime.current = track;
  const segments: Span[] = draft
    ? selectRanges(expandedRanges, draft.from, draft.to, false)
    : saved;
  const live = useRef(segments);
  live.current = segments;
  const from = segments[0]?.from ?? 0,
    to = segments.at(-1)?.to ?? 0;
  const retainedLength = lengthOf(segments);
  const clockMap = React.useMemo(
    () =>
      timing(
        { speed: g.speed, fadeIn: g.fadeIn, fadeOut: g.fadeOut },
        retainedLength,
      ),
    [g.speed, g.fadeIn, g.fadeOut, retainedLength],
  );
  const duration = clockMap.duration;
  const elapsed = draft ? lengthOf(selectRanges(segments, 0, time, false)) : track.elapsed(time);
  const displayTime = (n: number) => (duration < 60 ? n.toFixed(2) : clock(n));
  const origin = useRef(0);
  const dock = useRef<HTMLDivElement>(null);
  const trimHeight = useRef(0);
  function beginTrim() {
    if (analysisJob.current) stop();
    const v = video.current;
    origin.current = pendingSeek.current ?? v.currentTime;
    trimHeight.current = dock.current.getBoundingClientRect().height;
    v.pause();
    curveOpen(false);
    choose(-2);
    select({ from: saved[0].from, to: saved.at(-1).to });
  }
  // Keep one seek in flight and only the most recent scrub target.
  const pendingSeek = useRef<number | null>(null);
  const seekFrame = useRef(0);
  function jump(t: number) {
    needle.current?.style.removeProperty("--playhead");
    const v = video.current;
    v.pause();
    if (v.seeking || seekFrame.current) pendingSeek.current = t;
    else {
      pendingSeek.current = null;
      if (Math.abs(v.currentTime - t) > 0.0001) v.currentTime = t;
    }
    seek(t);
  }
  function cancelTrim() {
    select(null);
    choose(-1);
    jump(origin.current);
  }
  function apply(ranges: Span[]) {
    const start = ranges[0].from,
      end = ranges.at(-1).to;
    const trim =
      start === 0 && end === photo.duration && ranges.length === 1
        ? undefined
        : { start, end, ranges };
    // Both preview and export
    // sample stabilization in source time, so the existing path remains valid.
    stop();
    select(null);
    choose(-1);
    jump(start);
    set((old) => ({ ...old, trim }));
  }
  function follow(v: HTMLVideoElement) {
    if (v.paused || v.seeking) return;
    const rs = live.current;
    if (!rs.length || v.currentTime >= rs.at(-1).to) {
      v.pause();
      return;
    }
    const next = rs.find((r) => r.to > v.currentTime);
    if (next && v.currentTime < next.from) v.currentTime = next.from;
  }

  const { w: cw, h: ch } = React.useMemo(
    () => bounds({ ...defaults, ...g.crop }, photo),
    [g.crop, photo.width, photo.height],
  );
  function stop() {
    analysisJob.current?.abort();
    analysisJob.current = null;
    report(null);
  }
  const analysisLabel = "กำลังวิเคราะห์การเคลื่อนไหว";
  const [preferredProfile, preferProfile] = useState(motionDefaults.profile);
  // Older projects only stored a path generated with Cinematic.
  const activeProfile = g.stabilization
    ? (g.stabilization.profile ?? 2)
    : preferredProfile;
  const [advancedMotion, showMotion] = useState(false);
  const motionOptions = g.stabilization?.options ?? advancedDefaults;
  useEffect(() => { if (tab !== 6) showMotion(false); }, [tab]);
  async function analyze(profile = activeProfile, options = motionOptions) {
    video.current.pause();
    fail("");
    stop();
    const job = (analysisJob.current = new AbortController());
    report(0);
    try {
      const { analyzeMotion } = await import("./videoCompatibility");
      const path = await analyzeMotion(
        file,
        photo.duration,
        g.trim?.ranges,
        job.signal,
        report,
        profile,
        options,
      );
      job.signal.throwIfAborted();
      group.current = false;
      set((old) => ({
        ...old,
        stabilization: {
          path,
          profile,
          options,
          power: old.stabilization?.power || motionDefaults.power,
        },
      }));
    } catch (e) {
      if (!job.signal.aborted) fail(e.message);
    } finally {
      if (analysisJob.current === job) stop();
    }
  }
  useEffect(() => {
    if (!draft && segments.length) {
      const v = video.current;
      if (
        !segments.some((r) => v.currentTime >= r.from && v.currentTime < r.to)
      )
        jump(from);
    }
  }, [g.trim, draft]);
  // Leave room for the primary audio track and muxing overhead.
  const targetRate =
    (Number(targetMB) * 8 * 1024 ** 2 * 0.98) / 1e6 / duration - 0.16;
  const max = Math.min(ch, cw);
  const [w, h] = dimensions(cw, ch, short || max);
  const [outWidth, outHeight] = videoLayout(w, h, border);
  const automaticRate=autoMbps(sourceRate,photo.width,photo.height,outWidth,outHeight)
  const effectiveRate = targetMB
    ? Math.min(60, Math.max(0.2, targetRate))
    : mbps || automaticRate;
  const [sourceCodec, setSourceCodec] = useState<string>();
  useEffect(() => {
    if (!sheet || sourceCodec) return;
    let live = true;
    void import("mediabunny").then(async ({Input,BlobSource,ALL_FORMATS}) => {
      if (!live) return;
      const input = new Input({source:new BlobSource(file, videoMemory.read),formats:ALL_FORMATS});
      try {
        const track = await input.getPrimaryVideoTrack();
        const codec = await track?.getCodec();
        if (live) setSourceCodec(codec || "unknown");
      } finally { input.dispose(); }
    }).catch(() => { if (live) setSourceCodec("unknown"); });
    return () => {live = false};
  }, [file,sheet,sourceCodec]);
  const smartEligible =
    !(g.trim?.ranges?.length > 1) &&
    !webm &&
    (!sourceCodec || sourceCodec === (hevc ? "hevc" : "avc")) &&
    !fps &&
    !short &&
    !targetMB &&
    !mbps &&
    !border.ratio &&
    !g.speed &&
    !g.crop &&
    !g.stabilization?.power &&
    !g.keys?.length &&
    !g.cube &&
    !renderNodes(g).length;
  const tooSmall = !!targetMB && targetRate < 0.2;
  const [pw, ph] = dimensions(
    photo.width,
    photo.height,
    Math.min(
      720,
      (1920 * Math.min(photo.width, photo.height)) /
        Math.max(photo.width, photo.height),
    ),
  );
  const estimate =
    smartEligible && smart
      ? (file.size * duration) / Math.max(photo.duration, 0.001)
      : estimateBytes(duration, effectiveRate);
  const fileSummary = sheet && (
    <small>
      {outWidth} × {outHeight} · {webm ? "VP9" : hevc ? "HEVC" : "H.264"} · ประมาณ{" "}
      {format(estimate)}
    </small>
  );
  useEffect(() => {
    if (!sheet) return;
    let live = true;
    support(false);
    const timer = setTimeout(async () => {
      const ok = await import("mediabunny")
        .then((m) =>
          m.canEncodeVideo("hevc", {
            width: outWidth,
            height: outHeight,
            bitrate: Math.round(effectiveRate * 1e6),
            frameRate: fps || undefined,
          }),
        )
        .catch(() => false);
      if (live) {
        support(ok);
        if (!ok && hevc && sourceCodec && !(smart && smartEligible && sourceCodec === "hevc")) {
          setHevc(false);
          fail("ไม่รองรับ HEVC ที่ค่านี้ เปลี่ยนเป็น H.264 แล้ว");
        }
      }
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [sheet, outWidth, outHeight, effectiveRate, fps, hevc, sourceCodec, smartEligible, smart]);
  const values = g.global;
  function patch(v: Record<string, number>) {
    if (tab === 14) {
      setMaskVisible(false);
      startPicking(false);
    }
    set((old) => {
      const global = { ...old.global, ...v };
      for (const field of Object.keys(v))
        if (v[field] === neutral(field) && !field.startsWith("cine"))
          delete global[field];
      return { ...old, global };
    });
  }
  const volume = g.volume ?? 100;
  const silent = !!g.muted || volume === 0;
  const audioGraph = useRef<{ context: AudioContext; gain: GainNode } | null>(
    null,
  );
  function syncAudio(
    activate = false,
    level = clipGain(g) *
      clockMap.envelope(
        clockMap.output(track.elapsed(video.current?.currentTime ?? 0)),
      ),
  ) {
    const v = video.current;
    if (!v) return;
    if (v.muted !== (level === 0)) v.muted = level === 0;
    // Mobile browsers can echo volume changes without attenuating playback.
    // Use just one gain stage and create it within a user gesture.
    if (!audioGraph.current) {
      const touch =
        navigator.maxTouchPoints > 0 || matchMedia("(pointer:coarse)").matches;
      if (!touch || !activate || !window.AudioContext) {
        try {
          v.volume = level;
        } catch {}
        if (
          !activate ||
          level === 1 ||
          !window.AudioContext ||
          Math.abs(v.volume - level) < 0.00001
        )
          return;
      }
      let context: AudioContext | undefined;
      try {
        context = new AudioContext();
        const gain = context.createGain();
        gain.gain.value = level;
        gain.connect(context.destination);
        context.createMediaElementSource(v).connect(gain);
        audioGraph.current = { context, gain };
        try {
          v.volume = 1;
        } catch {}
      } catch {
        void context?.close();
        try {
          v.volume = level;
        } catch {}
        return;
      }
    }
    const { context, gain } = audioGraph.current;
    gain.gain.cancelScheduledValues(context.currentTime);
    if (v.paused) gain.gain.value = level;
    else gain.gain.setTargetAtTime(level, context.currentTime, 0.008);
    if (activate && context.state !== "running")
      void context.resume().catch(() => fail("เปิดเสียงไม่ได้ ลองกดเล่นอีกครั้ง"));
  }
  React.useLayoutEffect(
    () => syncAudio(!video.current?.paused),
    [volume, silent, g.fadeIn, g.fadeOut],
  );
  useEffect(
    () => () => {
      void audioGraph.current?.context.close();
      audioGraph.current = null;
    },
    [],
  );
  const [wave, showWave] = useState<boolean | null>(null);
  useEffect(() => {
    if (wave !== null) return;
    if (tab === 8 || tab === -2) {
      showWave(true);
      return;
    }
    // Avoid competing with the first video frame on open.
    const timer = setTimeout(() => showWave(true), 900);
    return () => clearTimeout(timer);
  }, [tab, wave]);
  useEffect(() => {
    const v = video.current;
    let raf = 0;
    function update() {
      const t = track.elapsed(v.currentTime);
      const speed = clockMap.rate(t);
      if (Math.abs(speed - v.playbackRate) > 0.001) v.playbackRate = speed;
      if (g.fadeIn || g.fadeOut)
        syncAudio(false, clipGain(g) * clockMap.envelope(clockMap.output(t)));
      if (!v.paused && (g.speed || g.fadeIn || g.fadeOut))
        raf = requestAnimationFrame(update);
    }
    v.preservesPitch = !g.speed;
    update();
    return () => cancelAnimationFrame(raf);
  }, [playing, g.speed, g.fadeIn, g.fadeOut, track, volume, silent]);
  function setVolume(level: number) {
    syncAudio(true, clipGain({ volume: level }));
    set((old) => ({ ...old, volume: level, muted: false }));
  }
  // WebKit can finish moving the visual viewport after orientationchange.
  // Keep the modal and its hit targets in the same viewport, even on fullscreen exit.
  React.useLayoutEffect(() => {
    const editor = dialog.current!;
    const viewport = window.visualViewport;
    let frame = 0;
    let retries: number[] = [];
    function sync() {
      if (!editor.open || document.activeElement?.matches("input:not([type=range]), textarea, [contenteditable=true]")) return;
      if (viewport && (Math.abs(viewport.scale - 1) > 0.01 ||
          Math.abs(viewport.width - innerWidth) > 2 || viewport.height <= 0)) return;
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
      editor.scrollTop = editor.scrollLeft = 0;
      const dock = editor.querySelector<HTMLElement>(":scope > .veDock");
      if (dock && innerHeight >= innerWidth) dock.scrollTop = 0;
      const height = (viewport?.height || innerHeight) + "px";
      if (editor.style.height !== height) editor.style.height = height;
    }
    function queue() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    }
    function settle() {
      editor.style.removeProperty("height");
      queue();
      retries.forEach(id => clearTimeout(id));
      retries = [120, 360, 750].map(ms => window.setTimeout(queue, ms));
    }
    settle();
    window.addEventListener("orientationchange", settle);
    window.addEventListener("resize", settle);
    viewport?.addEventListener("resize", queue);
    viewport?.addEventListener("scroll", queue);
    return () => {
      window.removeEventListener("orientationchange", settle);
      window.removeEventListener("resize", settle);
      viewport?.removeEventListener("resize", queue);
      viewport?.removeEventListener("scroll", queue);
      retries.forEach(id => clearTimeout(id));
      cancelAnimationFrame(frame);
      editor.style.removeProperty("height");
    };
  }, [cinema]);
  // The timeline measures its visible width in its first passive effect.
  React.useLayoutEffect(() => {
    const d = dialog.current!;
    d.showModal();
    const cover = handoff?.cover;
    if (cover) {
      cover.getAnimations().forEach((a) => a.cancel());
      cover.style.transform = "";
      cover.className = "swipeNeighbor";
      cover.alt = "";
      canvas.current.parentElement.append(cover);
    }
    return () => d.close();
  }, []);
  useEffect(() => {
    const v = video.current!,
      url = videoURL(file);
    const originalEdge = Math.max(photo.width, photo.height);
    const hdSize = dimensions(
      photo.width,
      photo.height,
      (1920 * Math.min(photo.width, photo.height)) / originalEdge,
    );
    let width = pw,
      height = ph;
    const previewCanvas = canvas.current!;
    const pipe = pipeline(
      previewCanvas,
      width,
      height,
      undefined,
      originalEdge,
    );
    const quality = previewQuality();
    const prime = () => {
      if (stopped || document.hidden || !videoMemory.lookAhead) return;
      try { pipe.preparePreview(); } catch { /* normal render reports failures */ }
    };
    const warmId = window.requestIdleCallback
      ? window.requestIdleCallback(prime, { timeout: 600 })
      : window.setTimeout(prime, 90);
    let dropped = 0, lastScrub = -Infinity;
    const idle = idleVideo(file);
    let releaseTimer = 0,
      pressureUntil = 0;
    const performanceMemory = (performance as any).memory;
    function pressure() {
      pressureUntil = performance.now() + 15000;
      cancelRefine();
      reclaim.current();
    }
    function expire() {
      clearTimeout(releaseTimer);
      releaseTimer = window.setTimeout(() => {
        if (v.paused && !stopped) reclaim.current();
      }, videoMemory.idleMs);
    }
    window.addEventListener("memorypressure", pressure);
    const mobile = matchMedia("(pointer:coarse)").matches;
    let qualityScale = 1,
      previousHD = high.current;
    const stableHost = stableView.current;
    let mediaTime: number | undefined;
    let presented = 0,
      skipped = 0;
    let completedSeek = false;
    let refineTimer = 0,
      refined = false;
    const stillSize = dimensions(
      photo.width,
      photo.height,
      Math.min(
        1080,
        (1920 * Math.min(photo.width, photo.height)) / originalEdge,
      ),
    );
    function cancelRefine() {
      clearTimeout(refineTimer);
      refineTimer = 0;
      refined = false;
    }
    function refine() {
      refineTimer = 0;
      if (
        stopped ||
        v.seeking ||
        !v.paused ||
        adjusting.current ||
        high.current ||
        pendingSeek.current !== null ||
        document.hidden
      )
        return;
      refined = true;
      schedule();
    }
    let awaitingFrame = !!switching;
    const cover = handoff?.cover;
    let reveal = 0;
    let drawStart = 0;
    let firstFrame = true;
    function frameReady() {
      if (firstFrame) {
        firstFrame = false;
        setFilmReady(true);
      }
      stats.current.frames++;
      stats.current.ms += performance.now() - drawStart;
      if (awaitingFrame) {
        awaitingFrame = false;
        reveal = requestAnimationFrame(() => {
          loadingMedia("");
          if (!cover) return;
          if (matchMedia("(prefers-reduced-motion: reduce)").matches)
            return cover.remove();
          const fade = cover.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 140,
            fill: "forwards",
          });
          fade.onfinish = fade.oncancel = () => cover.remove();
        });
      }
    }
    let directFrame = false,
      lastLimit = 0;
    source.current = () => {
      if (!current.current.stabilization?.power)
        pipe.context.drawImage(v, 0, 0, width, height);
      return pipe.base(current.current, mediaTime ?? v.currentTime, v);
    };
    let stopped = false,
      frame = 0,
      last = -1;
    function schedule(immediate = false) {
      if (stopped) return;
      if (immediate) {
        if (frame) cancelAnimationFrame(frame);
        draw();
      } else if (!frame) frame = requestAnimationFrame(draw);
    }
    let lastRecipe: Grade,
      count = 0;
    function draw() {
      frame = 0;
      if (stopped || cancel.current || document.hidden || v.readyState < 2) return;
      try {
        drawStart = performance.now();
        follow(v);
        if (v.seeking) return;
        if (needle.current && pendingSeek.current === null)
          needle.current.style.setProperty(
            "--playhead",
            (100 * stripTime.current.elapsed(v.currentTime)) /
              stripTime.current.total +
              "%",
          );
        const grade = pickRef.current ?? current.current;
        if (lastRecipe !== grade || !v.paused || adjusting.current)
          idle.cancel();
        if (v.paused) expire();
        if (lastRecipe !== grade) {
          lastRecipe = grade;
          count =
            renderNodes(grade).length +
            Number(!!grade.cube || !!grade.keys?.length);
        }
        // Let the compositor present untouched playback without a canvas round trip.
        if (
          !original.current &&
          !grade.crop &&
          !grade.stabilization?.power &&
          !adjusting.current &&
          !count
        ) {
          if (v.style.opacity !== "1") v.style.opacity = "1";
          if (!stableHost.hidden) stableHost.hidden = true;
          frameReady();
          last = v.currentTime;
          return;
        }
        // Apply the pose measured for the decoded frame, even when playback
        // or UI work has advanced the element clock past its presentation time.
        const pts = mediaTime ?? v.currentTime;
        if (
          performanceMemory &&
          performanceMemory.jsHeapSizeLimit > 0 &&
          performance.now() > pressureUntil &&
          performanceMemory.usedJSHeapSize >
            performanceMemory.jsHeapSizeLimit * 0.85
        )
          pressure();
        const constrained = performance.now() < pressureUntil;
        // Rebuild just the processing surfaces. The media element and its clock stay live.
        // Refine only after the gesture settles, never between rapid seeks.
        if (constrained || !v.paused || high.current)
          cancelRefine();
        else if (adjusting.current) {
          clearTimeout(refineTimer);
          refineTimer = 0;
        }
        else if (!refined && !refineTimer && stillSize[0] > pw)
          refineTimer = window.setTimeout(refine, 550);
        // Keep the larger source after refinement. Playback downsamples before
        // colour passes without destroying the source at every play/pause.
        const [nextW, nextH] = high.current
          ? hdSize
          : !constrained &&
              (refined ||
                (!grade.stabilization?.power && width === stillSize[0]))
            ? stillSize
            : [pw, ph];
        if (previousHD !== high.current) {
          quality.reset();
          qualityScale = 1;
          previousHD = high.current;
        }
        if (width !== nextW || height !== nextH) {
          width = nextW;
          height = nextH;
          pipe.resizePreview(width, height);

          last = -1;
        }
        // Bound work before stabilization, crop and every color pass.
        const sd = !high.current && !refined;
        const longEdge = sd ? Math.max(pw, ph) : Math.max(width, height);
        const heavy =
          frameRate.current > 45 ||
          count > 2 ||
          !!(grade.stabilization?.power && count);
        // SD uses the short edge so portrait and landscape get the same detail.
        // Keep the source aspect ratio and never upscale small clips.
        const shortEdge = sd ? Math.min(pw, ph) : Math.min(width, height);
        const sdFloor = Math.ceil(longEdge * Math.min(1, 480 / shortEdge));
        const target = high.current
          ? heavy
            ? 1440
            : mobile
              ? 1600
              : 1920
          : longEdge;
        const dragLimit = Math.ceil(longEdge * Math.min(1, 540 / shortEdge));
        // Retain the upstream textures at their settled dimensions during
        // final-node edits. A resolution change invalidates every pass.
        const reusePrefix = v.paused && refined && count > 1 &&
          grade.upstream?.length && !grade.downstream?.length &&
          !grade.keys?.length && !constrained;
        const playingLimit =
          adjusting.current && !high.current && !reusePrefix
            ? Math.min(
                dragLimit,
                Math.max(
                  sdFloor,
                  Math.round(
                    Math.min(qualityScale, constrained ? 0.75 : 1) * target,
                  ),
                ),
              )
            : v.paused
              ? pendingSeek.current !== null
                ? sdFloor
                : 0
              : Math.min(
                  longEdge,
                  Math.max(
                    high.current ? 1280 : sdFloor,
                    Math.round(
                      Math.min(qualityScale, constrained ? 0.75 : 1) * target,
                    ),
                  ),
                );
        const started = performance.now();
        function observePlayback() {
          if (v.paused || adjusting.current) return;
          const now = performance.now();
          const totalDropped = v.getVideoPlaybackQuality?.().droppedVideoFrames ?? 0;
          skipped = Math.max(skipped, totalDropped - dropped);
          dropped = totalDropped;
          qualityScale = quality.observe(
            now,
            now - started,
            pts,
            1 / frameRate.current,
            v.playbackRate,
            high.current,
            skipped,
          );
          skipped = 0;
        }
        // A stabilized clip with no grading can present the renderer surface
        // directly, without uploading it to a second WebGL context.
        if (
          grade.stabilization?.power &&
          !grade.crop &&
          !adjusting.current &&
          !count &&
          !original.current
        ) {
          const surface = pipe.base(grade, pts, v, playingLimit);
          if (stableHost.firstChild !== surface)
            stableHost.replaceChildren(surface);
          if (stableHost.hidden) stableHost.hidden = false;
          if (v.style.opacity !== "0") v.style.opacity = "0";
          observePlayback();
          directFrame = true;
          last = pts;
          frameReady();
          return;
        }
        if (!stableHost.hidden) stableHost.hidden = true;
        const limit = playingLimit || longEdge;
        // Keep the paused source and crop stable. Only reduce shader resolution
        // during a slider drag, then reuse the same texture for the final pass.
        const sourceLimit = v.paused && pendingSeek.current === null && !constrained ? 0 : limit;
        const fresh =
          last !== pts ||
          v.style.opacity === "1" ||
          directFrame !== !!grade.stabilization?.power ||
          lastLimit !== sourceLimit;
        lastLimit = sourceLimit;
        if (fresh) {
          directFrame = !!grade.stabilization?.power;
          last = pts;
        }
        const frameImage = pipe.render(
          held.current
            ? {
                crop: grade.crop,
                stabilization: grade.stabilization,
                global: {},
              }
            : grade,
          pts,
          fresh,
          v,
          limit,
          !constrained &&
            completedSeek &&
            v.paused &&
            !adjusting.current &&
            !held.current &&
            !original.current &&
            pendingSeek.current === null &&
            (count > 1 ||
              !!grade.stabilization?.power ||
              !!grade.crop ||
              !!grade.cube ||
              !!grade.global.fullBlur),
          !constrained &&
            !v.paused &&
            !held.current &&
            !original.current &&
            !adjusting.current &&
            mediaTime !== undefined &&
            !skipped && qualityScale === 1 && count >= 2,
          sourceLimit,
        );
        if (
          v.paused &&
          !constrained &&
          !high.current &&
          !refineTimer &&
          count >= 2 &&
          !grade.crop &&
          !grade.stabilization?.power &&
          !grade.keys?.length &&
          !nodes(grade).some((n) => n.global.grainMotion) &&
          originalEdge <= 4096 &&
          qualityScale === 1 &&
          v.requestVideoFrameCallback &&
          !held.current &&
          !original.current &&
          !adjusting.current
        ) {
          idle.queue(
            pts,
            frameRate.current,
            pw,
            ph,
            () =>
              !stopped &&
              v.paused &&
              !v.seeking &&
              current.current === grade &&
              !high.current &&
              !adjusting.current &&
              !held.current &&
              !original.current &&
              pendingSeek.current === null,
            (image, time) => pipe.warmFrame(grade, image, time),
          );
        }
        completedSeek = false;
        if (fresh) observePlayback();
        frameReady();
        if (v.style.opacity === "1") v.style.opacity = "0";
        const other = original.current;
        if (other && other.dataset.shaped) {
          // The pipeline already applied framing, stabilization and keyframe motion.
          // Match the remaining shader geometry without applying any color nodes.
          const geometry = { ...defaults };
          for (const key of [...Object.keys(shapeDefaults), "distortion"])
            geometry[key] = grade.crop?.[key] ?? defaults[key];
          compareDraw.current ??= renderer(other, true);
          compareDraw.current(frameImage, geometry, undefined, -1, true, -1, limit, undefined, -1, [geometry]);
        } else if (other) {
          if (
            other.width !== frameImage.width ||
            other.height !== frameImage.height
          ) {
            other.width = frameImage.width;
            other.height = frameImage.height;
          }
          other.getContext("2d", videoSurface).drawImage(frameImage, 0, 0);
        }
      } catch (e) {
        frameReady();
        v.pause();
        fail(e.message);
      }
    }
    redraw.current = schedule;
    let callback = 0;
    // A decoded frame is already synchronized with presentation. Avoid an extra vsync.
    function next(_: number, info: VideoFrameCallbackMetadata) {
      if (stopped) return;
      callback = v.requestVideoFrameCallback(next);
      if (document.hidden) return;
      // A late decoder callback must not replace the displayed frame on pause.
      if (v.seeking || (!frame && (info.mediaTime === mediaTime ||
          (v.paused && last >= 0 && !firstFrame)))) return;
      skipped = presented
        ? Math.max(0, info.presentedFrames - presented - 1)
        : 0;
      presented = info.presentedFrames;
      mediaTime = info.mediaTime;
      if (frame) cancelAnimationFrame(frame);
      draw();
    }
    function playbackTick() {
      callback = 0;
      if (stopped || v.paused) return;
      if (last !== v.currentTime && !frame) draw();
      callback = requestAnimationFrame(playbackTick);
    }
    if (v.requestVideoFrameCallback)
      callback = v.requestVideoFrameCallback(next);
    else if (!v.paused) playbackTick();
    reclaim.current = () => {
      idle.cancel();
      if (stableHost.hidden) stableHost.replaceChildren();
      compareDraw.current?.releaseVideoCache();
      pipe.releasePreviewCache(stableHost.hidden ? null : stableHost.firstChild);
      last = -1;
    };
    let resumeVisible = false;
    function visibility() {
      dropped = v.getVideoPlaybackQuality?.().droppedVideoFrames ?? 0;
      presented = skipped = 0;
      quality.resume();
      if (document.hidden) {
        if (!v.paused && !cancel.current) {
          resumeVisible = true;
          v.pause();
        }
        cancelRefine();
        reclaim.current();
      } else {
        if (resumeVisible && !cancel.current) void v.play().catch(() => {});
        resumeVisible = false;
        schedule();
      }
    }
    document.addEventListener("visibilitychange", visibility);

    v.onpause = () => {
      if (stopped || !v.paused) return;
      cancelRefine();
      if (!v.seeking && pendingSeek.current === null && !adjusting.current && !cancel.current) {
        refined = true;
        schedule();
      }
      expire();
    };
    v.onplaying = () => {
      idle.cancel();
      clearTimeout(releaseTimer);
      dropped = v.getVideoPlaybackQuality?.().droppedVideoFrames ?? 0;
      presented = skipped = 0;
      quality.resume();
      if (!v.requestVideoFrameCallback && !callback)
        callback = requestAnimationFrame(playbackTick);
    };
    v.onloadeddata = () => {
      if (photo.needsCover)
        void videoCover(v)
          .then(onCover)
          .catch(() => {});
      if (current.current.trim) v.currentTime = current.current.trim.start;
      schedule();
    };
    v.onseeking = () => {
      idle.cancel();
      dropped = v.getVideoPlaybackQuality?.().droppedVideoFrames ?? 0;
      presented = skipped = 0;
      cancelRefine();
      quality.resume();
      mediaTime = undefined;
    };
    v.onseeked = () => {
      if (v.seeking || stopped) return;
      // Coalesce stale completions while keeping visible feedback on long drags.
      const now = performance.now();
      const target = pendingSeek.current;
      if (v.paused) mediaTime = undefined;
      if (target === null || Math.abs(target - v.currentTime) <= 0.0001 ||
          now - lastScrub >= 66) {
        lastScrub = now;
        last = -1;
        completedSeek = v.paused;
        schedule(v.paused);
        completedSeek = false;
      }
      if (pendingSeek.current === null || seekFrame.current) return;
      function continueSeek() {
        seekFrame.current = 0;
        if (stopped || v.seeking) return;
        const target = pendingSeek.current;
        pendingSeek.current = null;
        if (target === null) return;
        if (Math.abs(v.currentTime - target) > 0.0001) v.currentTime = target;
        else schedule();
      }
      // Graded frames are already copied to the GPU. Only native playback
      // needs a paint opportunity before the decoder is advanced again.
      if (v.style.opacity === "1")
        seekFrame.current = requestAnimationFrame(continueSeek);
      else continueSeek();
    };
    v.preload = "auto";
    v.src = url;
    v.load();
    return () => {
      analysisJob.current?.abort();
      captureJob.current?.abort();
      stopped = true;
      v.onpause = v.onplaying = v.onloadeddata = v.onseeking = v.onseeked = null;
      redraw.current = () => {};
      source.current = null;
      stableHost.replaceChildren();
      idle.cancel();
      clearTimeout(releaseTimer);
      window.removeEventListener("memorypressure", pressure);
      document.removeEventListener("visibilitychange", visibility);
      cancelRefine();
      cancelAnimationFrame(reveal);
      cancelAnimationFrame(seekFrame.current);
      seekFrame.current = 0;
      pendingSeek.current = null;
      cover?.remove();
      grading.current?.abort();
      cancel.current?.abort();
      cancelAnimationFrame(frame);
      if (v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(callback);
      else cancelAnimationFrame(callback);
      v.pause();
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      reclaim.current = () => {};
      if (window.cancelIdleCallback) window.cancelIdleCallback(warmId);
      else clearTimeout(warmId);
      pipe.dispose();
      // Release the preserved drawing buffer on unmount, not on a file
      // change that reuses this same canvas. Never create a context here.
      if (!previewCanvas.isConnected) previewCanvas.width = previewCanvas.height = 0;
    };
  }, [file]);
  React.useLayoutEffect(() => {
    // ThumbRange already batches moves per frame. Playing video has its own frame clock.
    if (
      adjusting.current &&
      video.current &&
      !video.current.paused &&
      video.current.readyState >= 3
    )
      return;
    redraw.current(adjusting.current);
  }, [g, compare, picking, maskActive, tab === 14]);

  const grading = useRef<AbortController | null>(null);
  const [autoBusy, setAutoBusy] = useState(false);
  const [gradeProgress,progressGrade]=useState("");
  async function autoGrade(tone: "auto" | Tone = "auto") {
    if (grading.current) return;
    let direction=defaultDirection;
    let refs:File[]=[], ids:string[]=[], refine=false;
    video.current?.pause();
    showMenu("");
    if (
      tone === "auto" &&
      !(await ask({
        title: "AI Cinematic",
        content:<GradeReferences items={matchLibrary.items} onChange={(files,selected,again,options)=>{direction=options;refs=files;ids=selected;refine=again}}/>,
        message:
          "ส่งคำสั่งและภาพย่อจากแต่ละคลิปสูงสุด 4 เฟรมพร้อม REF ที่เลือกไปยัง OpenAI ใช้โควตา AI ของคุณ",
        action: "ปรับสีอัตโนมัติ",
      }))
    )
      return;
    const job = (grading.current = new AbortController());
    setAutoBusy(true);
    fail("");
    split(false);
    const original = current.current;
    try {
      progressGrade("กำลังเตรียมภาพอ้างอิง");
      const images=await prepareRefs(refs,job.signal);
      const total=ids.length+1;
      let variant="",anchors:Blob[]=[];
      const prompt=direction.prompt.trim();
      async function gradeOne(source:File,base:Grade,t:ReturnType<typeof timeline>,index:number){
        const counter=total>1?" · "+index+"/"+total:"";
        progressGrade("กำลังวิเคราะห์สี"+counter);
        const input=filmBase(base,direction.film);
        const shot=index>1&&anchors.length>0;
        const targets=shot?anchors:images;
        const run=(style:string)=>cinematic(source,input,t,job.signal,tone,targets,refine?"reserve":"first",prompt,style,shot);
        let first:Grade;
        if(index===1&&direction.variations){
          const choices=["Natural","Cinematic","Dramatic"];
          const grades:Grade[]=[],urls:string[]=[];
          try{
            for(const style of choices){
              progressGrade("กำลังสร้างโทน "+style);
              const result=await run(style);
              grades.push(result);
              urls.push(URL.createObjectURL((await shotFrames(source,result,t,job.signal))[1]));
            }
            job.signal.throwIfAborted();
            setAutoBusy(false);
            const answer=await ask({title:"เลือกโทนสี",action:"ใช้โทนนี้",choices:(selected,choose)=>
              <article className="toneChoices">{choices.map((name,i)=><button type="button" key={name} aria-pressed={selected===i} onClick={()=>choose(i)}><img src={urls[i]} alt=""/>{name}</button>)}</article>});
            if(!answer){job.abort();job.signal.throwIfAborted()}
            setAutoBusy(true);
            variant=choices[Number(answer!.name)];
            first=grades[Number(answer!.name)];
          }finally{urls.forEach(url=>URL.revokeObjectURL(url))}
        }else first=await run(variant);
        if(!refine)return first;
        job.signal.throwIfAborted();
        progressGrade("กำลังตรวจและปรับซ้ำ"+counter);
        return cinematic(source,first,t,job.signal,tone,targets,"refine",prompt,variant,shot);
      }
      const next=await gradeOne(file,original,track,1);
      if(ids.length&&direction.shots)anchors=await shotFrames(file,next,track,job.signal);
      if (job.signal.aborted || current.current !== original) return;
      group.current = false;
      set(() => next);
      if(current.current!==next)return;
      openTool(0);
      let completed=1;
      for(const id of ids){
        try{
          job.signal.throwIfAborted();
          const row=await matchLibrary.read(id);
          if(!row?.video||!row.duration)throw Error("ไม่พบคลิป");
          const old=row.videoRecovery??row.videoGrade??{global:{}};
          const cube=luts.find(l=>l.name===old.lutName);
          if(old.lutName&&!cube)throw Error("ไม่พบ LUT "+old.lutName);
          const source=await matchLibrary.load(id);
          const ranges=old.trim?.ranges??[{from:old.trim?.start??0,to:old.trim?.end??row.duration}];
          const result=await gradeOne(source,{...old,cube},timeline(ranges),completed+1);
          job.signal.throwIfAborted();
          await matchLibrary.save(id,result,source,job.signal);
          completed++;
        }catch(error){
          if(job.signal.aborted){message("หยุดแล้ว · สำเร็จ "+completed+"/"+total+" คลิป");return}
          throw Error("สำเร็จ "+completed+"/"+total+" คลิป · "+error.message);
        }
      }
      message(total>1?"ปรับสีครบ "+completed+" คลิป":"ปรับสีแล้ว แก้ต่อได้ในโหนดสี");
    } catch (e: any) {
      if (!job.signal.aborted) fail(e.message || "ปรับสีไม่ได้");
    } finally {
      grading.current = null;
      setAutoBusy(false);
    }
  }
  async function back() {
    if (analysisJob.current) return stop();
    if (grading.current) return grading.current.abort();

    if (captureJob.current) return captureJob.current.abort();
    if (still) return setStill(null);
    if (presetFrame) return finishPreset(false);
    if (menu) return showMenu("");
    if (sheet && !result && !home && progress === null) return page("home");
    if (compare && !sheet) return split(false);
    if (draft) return cancelTrim();
    if (freeze) return showCrop(null);

    if (saving) return;
    if (progress !== null) {
      cancel.current?.abort();
      return;
    }
    if (sheet) {
      options(false);
      showMac(false);
      setPairCode("");
      showBorder("");
      ready(null);
      fail("");
      return;
    }
    video.current.pause();
    savingNow(true);
    try {
      if (
        importDone &&
        !(await importDone.then(
          () => true,
          () => false,
        ))
      ) {
        savingNow(false);
        if (
          await ask({
            title: "วิดีโอยังไม่ถูกบันทึกลงคลัง",
            message: "การแก้ไขจะหายไปเมื่อปิดคลิป โปรดส่งออกก่อนหากต้องการเก็บไว้",
            action: "ปิดคลิป",
            cancel: "แก้ไขต่อ",
          })
        )
          close();
        return;
      }
      await persist();
      close();
    } catch {
      fail("บันทึกการแก้ไขไม่ได้ กรุณาตรวจสอบพื้นที่ว่าง");
      savingNow(false);
    }
  }
  const [macPanel,showMac]=useState(false);
  const [pairCode,setPairCode]=useState("");
  const [exportLabel,setExportLabel]=useState("");
  async function start(remote=false) {
    if (cancel.current) return;
    void recovery.current.flush();
    video.current.pause();
    reclaim.current();
    const job = (cancel.current = new AbortController());
    page("home");
    setExportLabel(remote?"กำลังจับคู่ Mac":"กำลังส่งออกวิดีโอ");
    if(remote){showMac(false);setPairCode("");}
    tick(0);
    fail("");
    try {
      const { encode } = await import("./videoExport");
      const args:Parameters<typeof encode> = [
        file,
        g,
        w,
        h,
        dimensions(
          photo.width,
          photo.height,
          Math.min(photo.width, photo.height) *
            Math.min(1, Math.max(w / cw, h / ch)),
        ),
        effectiveRate,
        webm,
        job.signal,
        n=>exportMeter.current(n),
        keepInfo,
        undefined,
        fps || undefined,
        border,
        smartEligible && smart,
        true,
        hevc,
      ];
      const output = remote ? await (await import("./remoteRender")).renderLink(job.signal,setExportLabel,()=>{},args,pairCode) : await encode(...args);
      if (!output) throw Error("ไม่ได้รับวิดีโอ");
      if (!job.signal.aborted) {
        rememberExport({
          profile,
          short,
          rate: targetMB ? effectiveRate : mbps,
          webm,
          hevc,
          smart,
          keep: keepInfo,
          fps,
        });
        ready(output);
        tick(null);
        if (
          navigator.share &&
          (!navigator.canShare || navigator.canShare({ files: [output.file] }))
        )
          void navigator.share({ files: [output.file] }).catch(() => {});
      }
    } catch (e) {
      if (!job.signal.aborted)
        fail(e.message || "ส่งออกไม่ได้ ลองปรับลดความละเอียด");
    } finally {
      cancel.current = null;
      redraw.current();
      tick(null);
    }
  }
  const k = zone * 3,
    hue = values["grade" + k] || 0,
    sat = values["grade" + (k + 1)] || 0;
  function wheel(e: React.PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) * 2) / box.width - 1,
      y = 1 - ((e.clientY - box.top) * 2) / box.height;
    const distance = Math.hypot(x, y);
    patch({
      ["grade" + k]:
        distance < 0.008
          ? hue
          : Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360),
      ["grade" + (k + 1)]: Math.round(Math.min(1, distance) * 100),
    });
  }
  const [fx, setFx] = useState(0);
  const filmControls = [
    ["cineLift", "สมดุลแสง", -3.6, 19, 0.01],
    ["cineSkin", "โทนผิว", 0, 100],
    ["cineAmber", "Amber & Teal", 0, 100],
    ["cineOlive", "Olive Gold", 0, 100],
    ["cineToe", "ยกเงาฟิล์ม", 0, 15, 0.01],
  ].filter(([key]) => key in values);
  const controls =
    tab === 0
      ? [...filmControls, ...light]
      : tab === 1
        ? colors
        : tab === 2
          ? []
          : tab === 3
            ? ["เฉดสี", "ความอิ่มตัวของสี", "ความสว่าง"].map((name, i) => [
                "mixer" + (mix * 3 + i),
                name,
                -100,
                100,
                1,
                [
                  [hues[(mix + 7) % 8], hues[mix], hues[(mix + 1) % 8]].join(
                    ",",
                  ),
                  "#888," + hues[mix],
                  "black," + hues[mix] + ",white",
                ][i],
              ])
            : [
                [
                  "grade" + k,
                  "เฉดสี",
                  0,
                  360,
                  1,
                  "red,yellow,lime,cyan,blue,magenta,red",
                ],
                ["grade" + (k + 1), "ความอิ่มตัว", 0],
                ["grade" + (k + 2), "ความสว่าง"],
                ["blend", "การผสม", 0],
                ["balance", "สมดุล"],
              ];
  const fields = Object.keys(values).filter((k) => values[k] !== neutral(k));
  const hslKey = (k: string) =>
    /^pro(Picked|Hue|Sat|Light|Shift|Boost|Lift)/.test(k);
  const curveKey = (k: string) => /^proK\d+$/.test(k);
  const extraPanel = tab === 14 || tab === 15;
  const colorExtra = (k: string) =>
    hslKey(k) || curveKey(k) || /^(mono|grade|mixer|blend|balance)/.test(k);
  const edited = [
    !!g.curves ||
      fields.some((k) => k.startsWith("cine")) ||
      light.some(([k]) => fields.includes(String(k))),
    fields.some(colorExtra) || colors.some(([k]) => fields.includes(String(k))),
    fields.some((k) => effectKeys.includes(k)),
  ];
  const panel = useRef<HTMLDivElement>(null);
  const lastTool = useRef(tab >= 0 ? tab : 0);
  const [turning, turn] = useState(false);
  const subtoolStart = useRef<{
    grade: Grade;
    past: Grade[];
    future: Grade[];
  } | null>(null);
  const colorPanel = tab === 3 || tab === 4 || extraPanel;
  function cancelSubtool() {
    const snapshot = subtoolStart.current;
    if (snapshot) {
      past.current = snapshot.past;
      future.current = snapshot.future;
      commit((current.current = snapshot.grade));
    }
    openTool(curveMode ? 0 : 1);
  }
  function openTool(i: number, curve = false) {
    turn(false);
    subtoolStart.current =
      curve || i === 3 || i === 4 || i === 14 || i === 15
        ? {
            grade: current.current,
            past: past.current.slice(),
            future: future.current.slice(),
          }
        : null;
    if (curve) {
      setView({ zoom: 1, offset: [0, 0] });
      split(false);
    }
    if (i === 14) {
      video.current.pause();
      split(false);
      startPicking(true);
      const dock = panel.current?.parentElement;
      if (dock && panel.current) {
        const tabs = dock.querySelector(".veTabs");
        panel.current.style.setProperty(
          "--hsl-height",
          panel.current.getBoundingClientRect().height +
            (tabs?.getBoundingClientRect().height ?? 0) +
            "px",
        );
      }
    }
    curveOpen(curve);
    lastTool.current = i;
    choose(i);
  }
  function swipeControls(down: boolean) {
    if (tab === 3 || tab === -2 || panel.current?.dataset.closing) return;
    if (!down) {
      if (tab === -1) openTool(lastTool.current);
      return;
    }
    if (tab === -1 && zoom === 1 && !analysisJob.current && !grading.current) {
      const stage = canvas.current?.parentElement;
      if (stage) return pullPreviewLayer(stage, true, () => void back());
      return;
    }
    if (panel.current)
      return pullPreviewLayer(panel.current, false, () => {
        if (colorPanel || curveMode) return openTool(curveMode ? 0 : 1);
        curveOpen(false);
        choose(-1);
      });
  }
  const [{ zoom, offset }, setView] = useState({ zoom: 1, offset: [0, 0] });
  React.useLayoutEffect(() => {
    reflectZoom(zoom, canvas.current.style.transform);
    redraw.current();
  }, [zoom, offset]);
  const viewTransform = `translate(${offset[0] * (zoom - 1) * 50}%,${offset[1] * (zoom - 1) * 50}%) scale(${zoom})`;
  const gestures = usePhotoGestures({
    brushMode: picking && tab === 14,
    zoom,
    offset,
    commit: (zoom, offset) => setView({ zoom, offset }),
    onTransform: reflectZoom,
    enabled:
      !cinema &&
      !presetFrame &&
      !still &&
      !loading &&
      !freeze &&
      !sheet &&
      !draft &&
      !compare &&
      !menu &&
      !saving,
    dragLayers: () => [video.current, stableView.current],
    step: async (i, transition) => {
      if (!neighbor || !transition || saving) return transition?.cancel();
      video.current.pause();
      const nextVideo = neighbor(i).video;
      if (!nextVideo) loadingMedia("กำลังเปิดรูป");
      const waiting = nextVideo
        ? window.setTimeout(() => loadingMedia("กำลังเปิดวิดีโอ"), 400)
        : 0;
      savingNow(true);
      try {
        await persist();
        if (!nextVideo) await transition.ready;
        await navigate(i, transition, subtool ? (curveMode ? 0 : 1) : tab);
      } catch {
        loadingMedia("");
        transition.cancel();
        savingNow(false);
        fail("บันทึกหรือเปิดสื่อถัดไปไม่ได้");
      } finally {
        clearTimeout(waiting);
      }
    },
    before: (value: boolean) => {
      if (value === held.current) return;
      held.current = value;
      showBefore(value);
      redraw.current();
    },
    adjacent:
      neighbor && analysis === null && !saving
        ? (i) => (neighbor(i).video ? neighbor(i).src : null)
        : null,
    onTap: togglePlayback,
    onVertical: swipeControls,
  });
  const retryTouch = useRef(false);
  async function togglePlayback(earlyTouch = false) {
    const v = video.current;
    if (!segments.length || sheet || freeze) return;
    retryTouch.current = false;
    if (!v.paused) {
      v.pause();
      play(false);
      seek(v.currentTime);
      return;
    }
    // Flush the final target synchronously so play retains the touch activation.
    const target = pendingSeek.current ?? v.currentTime;
    pendingSeek.current = null;
    const start = target >= to - 0.001 || target < from ? from : target;
    if (Math.abs(start - v.currentTime) > 0.0001) v.currentTime = start;
    try {
      v.playbackRate = clockMap.rate(track.elapsed(start));
      v.preservesPitch = !g.speed;
      if (
        audioGraph.current ||
        silent ||
        volume !== 100 ||
        g.fadeIn ||
        g.fadeOut
      )
        syncAudio(true);
      const started = v.play();
      play(!v.paused);
      await started;
    } catch (e) {
      if (video.current !== v || e.name === "AbortError") return;
      play(!v.paused);
      // Some touch browsers grant media activation only on release.
      if (earlyTouch && e.name === "NotAllowedError") retryTouch.current = true;
      else fail("เล่นวิดีโอไม่ได้");
    }
  }
  const sliders = (items: any[][], sourceValues = values, apply = patch, resetValues?: Record<string,number>) =>
    items.map(([field, label, min = -100, max = 100, step = 1, gradient]) => {
      const value = sourceValues[field] ?? neutral(String(field));
      return (
        <div className="slider thumbOnly" key={field}>
          <span>
            {label}
            <output>
              {value > 0 && +min < 0 ? "+" : ""}
              {+step < 1 ? value.toFixed(2) : value}
            </output>
          </span>
          <SliderActivity.Provider value={sliderActivity}>
            <ThumbRange
              label={label}
              value={value}
              gradient={gradient}
              min={min}
              max={max}
              step={step}
              set={(v) => apply({ [field]: v })}
              reset={() => apply({ [field]: resetValues?.[field] ?? neutral(String(field)) })}
              end={() => {}}
            />
          </SliderActivity.Provider>
        </div>
      );
    });
  const advancedControls = (
    <AdvancedColor
      mode={tab === 14 ? 1 : tab === 15 ? 2 : 0}
      a={values}
      patch={patch}
      sliders={sliders}
      picking={picking}
      pick={(v) => {
        if (v) {
          video.current.pause();
          split(false);
        }
        startPicking(v);
      }}
    />
  );
  const subtool = colorPanel || curveMode;
  const sectionName = curveMode ? "เคิร์ฟ" : tab === 4 ? "การเกลี่ยสี" : tabs[tab];
  const sectionEdited = curveMode
    ? !!g.curves
    : extraPanel
      ? fields.some(tab === 14 ? hslKey : curveKey)
      : colorPanel
        ? fields.some((key) =>
            tab === 3
              ? key.startsWith("mixer")
              : /^(grade|balance|blend)/.test(key),
          )
        : edited[tab];
  function resetSection() {
    if (tab === 14) {
      setMaskVisible(false);
      startPicking(false);
    }
    set((old) => {
      if (curveMode) return { ...old, curves: undefined };
      const global = { ...old.global };
      for (const key of Object.keys(global)) {
        if (
          (tab === 14 && hslKey(key)) ||
          (tab === 15 && curveKey(key)) ||
          (tab === 1 && colorExtra(key)) ||
          (tab === 3 && key.startsWith("mixer")) ||
          (tab === 4 && /^(grade|balance|blend)/.test(key))
        )
          delete global[key];
      }
      if (tab === 2) for (const key of effectKeys) delete global[key];
      for (const [field] of controls) delete global[field];
      return { ...old, global, curves: tab === 0 ? undefined : old.curves };
    });
  }
  const curveProps = {
    confirmReset: () =>
      ask({ title: "รีเซ็ตเคิร์ฟ", message: "รีเซ็ตเคิร์ฟช่องสีนี้หรือไม่?" }),
    channel,
    C,
    curves: g.curves ?? defaults.curves,
    change: (curves: number[][][]) =>
      set((old) => ({
        ...old,
        curves:
          JSON.stringify(curves) === JSON.stringify(defaults.curves)
            ? undefined
            : curves,
      })),
  };

  return createPortal(
    <dialog
      ref={dialog}
      data-cinema={cinema || undefined}
      data-handoff={handoff && tab === handoff.tab ? true : undefined}
      onPointerDownCapture={(e) => {
        group.current = false;
        if (
          menu === "history" &&
          !(e.target as Element).closest(".historyPanel,.historyToggle")
        )
          showMenu("");
      }}
      onFocusCapture={(e) => {
        if (
          menu === "history" &&
          !e.target.closest(".historyPanel,.historyToggle")
        )
          showMenu("");
      }}
      onPointerUp={() => (group.current = false)}
      onKeyDownCapture={() => (group.current = false)}
      className={"videoEdit" + (turning ? " veTurning" : "")}
      onCancel={(e) => {
        e.preventDefault();
        if (cinema) return full(false);
        if (menu === "history") showMenu("");
        else void back();
      }}
    >
      {loading && (
        <div
          className={
            "busy veSwitch" + (handoff?.cover || saving ? " veWaiting" : "")
          }
          role="status"
        >
          <AIProgress kind="process" label={loading} />
        </div>
      )}
      {progress === null && (pin || tab === 11) && (
        <Scope {...{ mode, video, canvas, stableView }} />
      )}
      <header className="editorHead">
        <button className="backToLibrary" aria-label="กลับ" onClick={back}>
          <ChevronLeft />
        </button>
        <div className="editorActions">
          <button
            className="historyToggle"
            aria-label="ประวัติการแก้ไข"
            aria-expanded={menu === "history"}
            disabled={!!draft}
            onClick={() => showMenu(menu === "history" ? "" : "history")}
          >
            <Undo2 />
          </button>
          <button
            className={hd ? "veHD selected" : "veHD"}
            aria-label="พรีวิว HD"
            aria-pressed={hd}
            onClick={() => {
              high.current = !hd;
              setHD(!hd);
              redraw.current();
            }}
          >
            HD
          </button>
          <button
            aria-label="ส่งออกวิดีโอ"
            disabled={!!draft || analysis !== null}
            onClick={() => {
              video.current.pause();
              page("home");
              capturePreview();
              options(true);
              fail("");
            }}
          >
            <Share />
          </button>
          <button
            className={compare ? "veCompareToggle selected" : "veCompareToggle"}
            aria-label="เปรียบเทียบแบบเลื่อน"
            aria-pressed={compare}
            disabled={!!draft}
            onClick={() => {
              curveOpen(false);

              axis(false);
              split(vertical || !compare);
            }}
          >
            <SplitSquareHorizontal />
          </button>
          <button
            aria-label="เพิ่มเติม"
            aria-expanded={menu === "more"}
            disabled={!!draft}
            onClick={() => {
              video.current.pause();
              showMenu("more");
            }}
          >
            <Ellipsis />
          </button>
        </div>
      </header>
      {menu === "history" && (
        <div className="historyBackdrop" onClick={() => showMenu("")}>
          <div
            className="historyPanel"
            role="group"
            aria-label="ประวัติการแก้ไข"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="historySteps">
              <button
                aria-label="ย้อนกลับ"
                disabled={!past.current.length}
                onClick={() => history()}
              >
                <Undo2 />
              </button>
              <button
                aria-label="ทำซ้ำ"
                disabled={!future.current.length}
                onClick={() => history(true)}
              >
                <Redo2 />
              </button>
            </div>
            <button
              disabled={!gradeEdited(g)}
              onClick={() => {
                showMenu("");
                set(() => ({ global: {} }));
              }}
            >
              <RotateCcw />
              รีเซ็ต
            </button>
          </div>
        </div>
      )}
      {toolkit.popup}
      {cinema && (
        <button
          className="uxExit"
          aria-label="ออกจากพรีวิวเต็มจอ"
          onClick={() => full(false)}
        />
      )}
      {menu === "more" && (
        <div className="moreBackdrop" onClick={() => showMenu("")}>
          <div className="morePanel" role="group" aria-label="เพิ่มเติม">
            <UXActions
              full={() => {
                showMenu("");
                split(false);
                full(true);
                if (video.current.paused) void togglePlayback();
              }}
              vertical={vertical}
              flip={() => {
                curveOpen(false);
                axis(!vertical);
                split(true);
              }}
            />
            <button onClick={grab}>
              <Camera />
              จับเฟรม
            </button>
            <button
              onClick={async () => {
                if (await savePreset({ ...values, curves: curveProps.curves }))
                  message("บันทึกพรีเซ็ตแล้ว");
              }}
            >
              <Save />
              บันทึกพรีเซ็ต
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                showMenu("copy");
              }}
            >
              <Copy />
              คัดลอกพรีเซ็ต
            </button>
            <button
              disabled={!copied}
              onClick={() => {
                if(copied.videoClip){
                  try{
                    const clip=copied.videoClip;
                    const next=pasteVideo(current.current,clip,photo.duration,luts);
                    group.current=false;
                    set(()=>next);
                    if(current.current!==next)return;
                    if(clip.options.includes("Color Match")){
                      pastedRefs.current.set(g,reference.snapshotRef());
                      pastedRefs.current.set(next,clip.ref);
                      reference.restoreReference(clip.ref);
                    }
                    message("วางพรีเซ็ตแล้ว");
                  }catch(error){message(error.message)}
                  return;
                }
                const next = pasteSettings(
                  { ...values, curves: g.curves },
                  copied,
                );
                set((old) => ({
                  ...old,
                  ...videoLook(next),
                  preset: undefined,
                }));
                message("วางพรีเซ็ตแล้ว");
              }}
            >
              <ClipboardPaste />
              วางพรีเซ็ต
            </button>
            <button
              onClick={() =>
                ask({
                  title: "รายละเอียดวิดีโอ",
                  action: "ปิด",
                  cancel: "",
                  content: (
                    <PhotoDetails
                      file={file}
                      pic={photo}
                      width={pw}
                      height={ph}
                      videoDuration={lengthOf(saved)}
                    />
                  ),
                })
              }
            >
              <Info />
              รายละเอียดวิดีโอ
            </button>
            <button className="deleteCurrent" onClick={() => remove()}>
              <Trash2 />
              ลบ
            </button>
            <UXActions tools={toolkit} />
            <button aria-pressed={monitor} onClick={() => watch(!monitor)}>
              <Info />
              {monitor ? "ซ่อน Perf" : "แสดง Perf Monitor"}
            </button>
          </div>
        </div>
      )}
      {menu === "copy" && (
        <CopySheet
          video nodeCount={stack.length} matchCount={stack.filter(n=>n.global.anchor0!=null).length}
          a={{ ...values, curves: curveProps.curves }}
          close={() => showMenu("")}
          save={(data,options) => {
            copy({...data,videoClip:copyVideo(g,options,photo.duration,reference.snapshotRef())});
            message("คัดลอกพรีเซ็ตแล้ว");
          }}
        />
      )}
      {notice && (
        <div role="status" className="flashStatus">
          {notice}
        </div>
      )}
      {freeze && (
        <div className="collage">
          <CollageCrop
            photo={freeze}
            initial={g.crop}
            adjustments={{ ...values, curves: g.curves ?? defaults.curves }}
            done={(a) => {
              if (a) {
                setView({ zoom: 1, offset: [0, 0] });
                set((old) => ({ ...old, crop: cropSettings(a) }));
              }
              showCrop(null);
            }}
          />
        </div>
      )}
      <div
        className="veStage"
        {...glass.handlers}
        onPointerDown={(e) => {
          if (e.target === canvas.current || e.target === e.currentTarget)
            gestures.down(e, canvas.current);
        }}
        onPointerMove={gestures.move}
        onPointerUp={(event) => {
          // Finish the brush gesture before committing a pick exits brush mode.
          gestures.up(event);
          glass.handlers.onPointerUp(event);
        }}
        onPointerCancel={gestures.up}
      >
        {picking && tab === 14 && (
          <div className="hslTarget" aria-hidden="true" />
        )}
        {glass.overlay}
        {reference.overlay}
        {monitor && <Monitor video={video} stats={stats} />}
        <canvas
          ref={canvas}
          style={
            {
              "--ratio": cw / ch || 1,
              transform: viewTransform,
            } as React.CSSProperties
          }
        />
        <div
          hidden
          ref={stableView}
          className="veStableSurface"
          style={{ "--ratio": cw / ch || 1 } as React.CSSProperties}
        />
        <video
          style={{ "--ratio": cw / ch || 1 } as React.CSSProperties}
          ref={video}
          playsInline
          onError={() => {
            handoff?.cover?.remove();
            loadingMedia("");
            fail("เล่นวิดีโอนี้ไม่ได้");
          }}
          onPlay={({ currentTarget: v }) => play(!v.paused)}
          onPause={({ currentTarget: v }) => {
            if (!v.paused) return;
            play(false);
          }}
          onTimeUpdate={({ currentTarget: v }) => {
            follow(v);
            if (pendingSeek.current === null) seek(v.currentTime);
          }}
        />
        {tab === -2 && <span className="veTrimHint">ลากขอบเพื่อเลือกช่วง</span>}

        {before && <span className="veBefore">ก่อน</span>}
        {compare && (
          <div
            className="split veCompare"
            data-horizontal={vertical || undefined}
            data-zoomed={zoom > 1}
            style={{ "--ratio": cw / ch || 1 } as React.CSSProperties}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              slideCompare(e, vertical);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                slideCompare(e, vertical);
            }}
          >
            {/* Clip in screen coordinates so the divider stays under the finger. */}
            <div className="veBeforeClip">
              <canvas key={Number(shaped)} ref={bindOriginal} data-shaped={shaped || undefined} style={{ transform: viewTransform }} />
            </div>
            <span>ก่อน</span>
            <span>หลัง</span>
            <div
              className="divider"
              style={
                vertical ? { top: "var(--split)" } : { left: "var(--split)" }
              }
            >
              <ChevronsLeftRight />
            </div>
            <input
              type="range"
              aria-label="เปรียบเทียบก่อนและหลัง"
              min="0"
              max="100"
              aria-orientation={vertical ? "vertical" : "horizontal"}
              defaultValue={50}
              step="0.1"
              onChange={(e) =>
                e.currentTarget.parentElement.style.setProperty(
                  "--split",
                  e.target.value + "%",
                )
              }
            />
          </div>
        )}
        <output
          ref={zoomLabel}
          className="veZoomPercent"
          aria-label="ระดับซูม"
          hidden={zoom <= 1}
        >
          {Math.round(zoom * 100)}%
        </output>
        {zoom > 1 && (
          <button
            className="veZoom"
            aria-label="พอดีจอ"
            title="พอดีจอ"
            onClick={() => setView({ zoom: 1, offset: [0, 0] })}
          >
            <Scan size={18} />
          </button>
        )}
        {!before && !compare && tab === 0 && curveMode && (
          <CurvePanel {...curveProps} graph />
        )}
      </div>

      {!sheet && error && <small role="alert">{error}</small>}
      <div
        className="veDock"
        ref={dock}
        style={draft ? { height: trimHeight.current } : undefined}
      >
        <VideoTrim
          ready={filmReady}
          wave={!!wave}
          gain={clipGain(g)}
          clockMap={clockMap}
          audioStart={draft ? track.elapsed(from) : 0}
          cover={photo.src}
          needle={needle}
          expanded={tab === -2}
          playButton={
            <button
              disabled={!segments.length}
              aria-label={playing ? "หยุด" : "เล่น"}
              onPointerDown={(e) => {
                if (e.isPrimary && e.button === 0)
                  void togglePlayback(e.pointerType !== "mouse");
              }}
              onClick={(e) => {
                // Keyboard, accessibility and programmatic clicks have no pointer press.
                if (
                  e.detail === 0 ||
                  (retryTouch.current && video.current.paused)
                )
                  void togglePlayback();
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
          }
          readout={
            <span className="veClock">
              <span style={{ minWidth: displayTime(duration).length + "ch" }}>
                {displayTime(clockMap.output(elapsed))}
              </span>
              <span>/ {displayTime(duration)}</span>
            </span>
          }
          file={file}
          total={photo.duration}
          ranges={visibleRanges}
          startTrim={beginTrim}
          markers={g.keys ?? []}
          onMarker={(t) => {
            jump(t);
            openTool(10);
          }}
          toggleKey={(hit) => {
            jump(time);
            set((old) => {
              const keys = old.keys ?? [];
              return {
                ...old,
                keys: hit
                  ? keys.filter((k) => k.time !== hit.time)
                  : [...keys, { ...atTime(keys, time), time }].sort(
                      (a, b) => a.time - b.time,
                    ),
              };
            });
            if (!hit) openTool(10);
          }}
          track={track}
          frameRate={frameRate}
          draft={draft}
          change={(range) => {
            video.current.pause();
            select(range);
          }}
          apply={apply}
          cancel={cancelTrim}
          position={time}
          jump={jump}
        />
        {!presetFrame && tab >= 0 && (
          <div
            className={
              "vePanel" +
              (tab === 4
                ? " gradeMode veGrade"
                : tab === 3
                  ? " veMix"
                  : extraPanel
                    ? tab === 14
                      ? " veMix veSecondaryColor veHsl"
                      : " veMix veSecondaryColor"
                    : "")
            }
            key={tab === 6 ? "stable" : "adjust"}
            ref={panel}
          >
            {tab === 9 && (
              <SliderActivity.Provider value={sliderActivity}>
                <VideoNodes
                  video={video}
                  library={nodePresets}
                  snapshots={snapshots}
                  notify={message}
                  saveSnapshots={async (rows) => {
                    await saveSnapshots(rows);
                    remember(rows);
                  }}
                  lock={(i) => {
                    group.current = false;
                    set((old) => {
                      const list = nodes(old);
                      list[i] = { ...list[i], locked: !list[i].locked };
                      return selectNode(old, list, old.upstream?.length ?? 0);
                    }, true);
                    group.current = false;
                  }}
                  opacity={(i, value) =>
                    set((old) => {
                      const list = nodes(old);
                      const global = { ...list[i].global };
                      if (value === 100) delete global.nodeOpacity;
                      else global.nodeOpacity = value;
                      list[i] = { ...list[i], global };
                      return selectNode(old, list, old.upstream?.length ?? 0);
                    })
                  }
                  autoGrade={autoGrade}
                  grade={g}
                  change={(next) => {
                    group.current = false;
                    set(() => next);
                  }}
                  select={(next) => {
                    commit((current.current = next));
                  }}
                  close={() => swipeControls(true)?.finish(true, true)}
                />
              </SliderActivity.Provider>
            )}
            {tab >= 10 && !extraPanel && (
              <>
                <div className="veTitle title">
                  <b>{tabs[tab]}</b>
                  {tab === 13 && advanced.length > 0 && (
                    <ResetButton
                      name="แปลงสี"
                      reset={() => {
                        startPicking(false);
                        set((old) => {
                          const global = { ...old.global };
                          for (const k of advanced) delete global[k];
                          return { ...old, global };
                        });
                      }}
                    />
                  )}
                  {tab === 12 && (
                    <>
                      {reference.visibilityButton}
                      {matchValues && (
                        <ResetButton
                          name="Color Match"
                          reset={() => editMatch()}
                        />
                      )}
                    </>
                  )}
                  {tab === 11 && (
                    <button
                      className="outline"
                      aria-pressed={pin}
                      onClick={() => pinScope(!pin)}
                    >
                      {pin ? "เลิกปักหมุด" : "ปักหมุด"}
                    </button>
                  )}
                  <button
                    className="outline finishSecondary"
                    onClick={() => swipeControls(true)?.finish(true, true)}
                  >
                    เสร็จสิ้น
                  </button>
                </div>
                <div key={tab} className="veControls studioTools">
                  {tab === 13 && advancedControls}
                  {tab === 12 && (
                    <>
                      {reference.controls}
                      {matchValues && <>
                        <div className="nodeTools matchSections" role="group" aria-label="ปรับ Color Match">
                          {matchGroups.map(({label,fields,icon:Icon},i) => fields.length > 0 && (
                            <button key={label} type="button" aria-pressed={activeMatchGroup===i}
                              onClick={() => setMatchSection(i)}><Icon aria-hidden="true"/>{label}</button>
                          ))}
                        </div>
                        {sliders(
                          matchGroups[activeMatchGroup].fields.map(([field,label])=>[field,label,0,100]),
                          // Legacy matches had full light, contrast, saturation and white balance.
                          { ...matchDefaults, matchLight:100, cm106:100, cm107:100, cm108:100, ...matchValues },
                          editMatch, matchDefaults,
                        )}
                      </>}
                      {reference.outputs}
                    </>
                  )}
                  {tab === 10 && <Keys {...{ g, set, time, video }} />}
                  {tab === 11 && (
                    <div className="scopeModes toolSegments" role="group" aria-label="รูปแบบสโคป">
                      {scopes.map((name, i) => (
                        <button
                          key={name}
                          aria-pressed={i === mode}
                          onClick={() => scope(i)}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
            {tab === 8 && (
              <>
                <div className="veTitle title audioHead">
                  <b>เสียง</b>
                  <button
                    className="outline veWaveToggle"
                    aria-pressed={!!wave}
                    onClick={() => showWave(!wave)}
                  >
                    คลื่นเสียง
                  </button>
                  <button
                    className="outline veMute"
                    aria-pressed={silent}
                    aria-label={silent ? "เปิดเสียง" : "ปิดเสียง"}
                    onClick={() =>
                      set((old) => ({
                        ...old,
                        muted: !silent,
                        volume: volume || 100,
                      }))
                    }
                  >
                    {silent ? <VolumeX size={16} /> : <Volume2 size={16} />}
                    {silent ? "เปิดเสียง" : "ปิดเสียง"}
                  </button>
                  {(silent || volume !== 100 || !!g.fadeIn || !!g.fadeOut) && (
                    <ResetButton
                      name="เสียง"
                      reset={() =>
                        set((old) => ({
                          ...old,
                          volume: 100,
                          muted: false,
                          fadeIn: 0,
                          fadeOut: 0,
                        }))
                      }
                    />
                  )}
                  <button
                    className="outline finishSecondary"
                    onClick={() => swipeControls(true)?.finish(true, true)}
                  >
                    เสร็จสิ้น
                  </button>
                </div>
                <div className="veControls veVolume">
                  <div className="slider thumbOnly">
                    <span>
                      ระดับเสียง<output>{silent ? 0 : volume}%</output>
                    </span>
                    <SliderActivity.Provider value={sliderActivity}>
                      <ThumbRange
                        label="ระดับเสียง"
                        gradient={undefined}
                        min={0}
                        max={100}
                        step={1}
                        value={silent ? 0 : volume}
                        set={setVolume}
                        reset={() => setVolume(100)}
                        end={() => {}}
                      />
                    </SliderActivity.Provider>
                  </div>
                  <Fades {...{ g, set, duration }} />
                </div>
              </>
            )}
            {tab === 6 && advancedMotion && (
              <MotionSettings initial={motionOptions} profile={activeProfile}
                cancel={()=>showMotion(false)}
                apply={(profile,options)=>{
                  showMotion(false);
                  if (g.stabilization?.power && profile===activeProfile &&
                      Object.keys(advancedDefaults).every(k=>k==="fill" || motionOptions[k]===options[k])) {
                    set(old=>({...old, stabilization:{...old.stabilization,options}}));
                  } else void analyze(profile,options);
                }}/>
            )}
            {tab === 6 && !advancedMotion && (
              <>
                <div className="veTitle title">
                  <b>{tabs[tab]}</b>
                  <button className="outline" disabled={analysis!==null}
                    onClick={()=>showMotion(true)}>ขั้นสูง</button>
                  {!!g.stabilization?.power && analysis === null && (
                    <ResetButton
                      name="กันสั่น"
                      reset={() =>
                        set((old) => ({
                          ...old,
                          stabilization: { ...old.stabilization, power: 0 },
                        }))
                      }
                    />
                  )}
                  <button
                    className="outline finishSecondary"
                    onClick={() => {
                      curveOpen(false);
                      swipeControls(true)?.finish(true, true);
                    }}
                  >
                    เสร็จสิ้น
                  </button>
                </div>
                <div className="veVideoTools">
                  <div
                    className="motionProfiles toolSegments"
                    role="group"
                    aria-label="โปรไฟล์กันสั่น"
                  >
                    {(
                      [
                        [4, "Smooth"],
                        [0, "มาตรฐาน"],
                        [1, "Vibration"],
                        [2, "Cinematic"],
                        ...(activeProfile===3 ? [[3,"กำหนดเอง"] as const] : []),
                      ] as const
                    ).map(([id, name]) => (
                      <button
                        key={id}
                        aria-pressed={activeProfile === id}
                        disabled={analysis !== null}
                        onClick={() => {
                          if (activeProfile === id) return;
                          if (g.stabilization) void analyze(id);
                          else preferProfile(id);
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  {g.stabilization && (
                    <button
                      className="veAnalyze"
                      disabled={analysis !== null}
                      onClick={() => analyze()}
                    >
                      วิเคราะห์อีกครั้ง
                    </button>
                  )}
                  {g.stabilization ? (
                    <label className="thumbOnly">
                      กันสั่น
                      <ThumbRange
                        label="ระดับกันสั่น"
                        min={0}
                        max={100}
                        step={1}
                        value={g.stabilization.power}
                        gradient={undefined}
                        set={(power) =>
                          set((old) => ({
                            ...old,
                            stabilization: { ...old.stabilization, power },
                          }))
                        }
                        reset={() =>
                          set((old) => ({
                            ...old,
                            stabilization: {
                              ...old.stabilization,
                              power: motionDefaults.power,
                            },
                          }))
                        }
                        end={() => {}}
                      />
                      <output>{g.stabilization.power}%</output>
                    </label>
                  ) : (
                    <button
                      className="veAnalyze"
                      disabled={analysis !== null}
                      onClick={() => analyze()}
                    >
                      วิเคราะห์การเคลื่อนไหว
                    </button>
                  )}
                </div>
              </>
            )}
            {((tab >= 0 && tab < 5) || extraPanel) && (
              <>
                <div
                  className={
                    subtool && tab !== 3 ? "gradeHead" : "veTitle title"
                  }
                >
                  <b>{subtool ? sectionName : g.name || tabs[tab]}</b>
                  {tab === 14 && (
                    <button
                      className="outline hslEye"
                      aria-label="แสดงพื้นที่สี HSL"
                      disabled={!values.proPicked}
                      aria-pressed={maskActive}
                      onClick={() => {
                        startPicking(false);
                        split(false);
                        setMaskVisible(!maskActive);
                      }}
                    >
                      {maskActive ? <Eye size={19} /> : <EyeOff size={19} />}
                    </button>
                  )}
                  {subtool && (
                    <button className="outline" onClick={cancelSubtool}>
                      ยกเลิก
                    </button>
                  )}
                  {tab === 0 && !curveMode && (
                    <button
                      className="outline curveOpen"
                      onClick={() => openTool(0, true)}
                    >
                      <ChartSpline size={17} /> เคิร์ฟ
                    </button>
                  )}
                  {tab === 1 && (
                    <button
                      className="outline curveOpen"
                      onClick={() => openTool(15)}
                    >
                      <ChartSpline size={17} /> เคิร์ฟสี
                    </button>
                  )}
                  {sectionEdited && (
                    <ResetButton
                      name={sectionName}
                      label={curveMode ? "รีเซ็ตเคิร์ฟทุกช่อง" : undefined}
                      reset={resetSection}
                    />
                  )}
                  <button
                    className={subtool ? "outline" : "outline finishSecondary"}
                    onClick={() => {
                      if (subtool) openTool(curveMode ? 0 : 1);
                      else swipeControls(true)?.finish(true, true);
                    }}
                  >
                    เสร็จสิ้น
                  </button>
                </div>
                {curveMode ? (
                  <CurvePanel {...curveProps} />
                ) : (
                  <div className="veControls" key={tab}>
                    {tab === 1 && (
                      <ColorActions
                        mono={values.mono}
                        toggle={() => patch({ mono: +!values.mono })}
                        hsl={() => openTool(14)}
                        grade={() => openTool(4)}
                        mix={() => openTool(3)}
                      />
                    )}
                    {tab === 3 && <MixerRow mix={mix} select={selectMix} />}
                    {tab === 4 && (
                      <>
                        <ZoneBar a={values} zone={zone} select={selectZone} />
                        <div
                          className="wheel"
                          aria-label="วงล้อสี"
                          onPointerDown={(e) => {
                            if (e.isPrimary && e.button === 0) {
                              e.currentTarget.setPointerCapture(e.pointerId);
                              turn(true);
                              wheel(e);
                            }
                          }}
                          onPointerMove={(e) => {
                            if (e.currentTarget.hasPointerCapture(e.pointerId))
                              wheel(e);
                          }}
                          onLostPointerCapture={() => turn(false)}
                          onDoubleClick={() =>
                            patch({
                              ["grade" + k]: 0,
                              ["grade" + (k + 1)]: 0,
                              ["grade" + (k + 2)]: 0,
                            })
                          }
                        >
                          <WheelMarker h={hue} s={sat} turning={turning} />
                        </div>
                        <div className="zoneDetails">
                          <div className="zoneLabel">{zoneNames[zone]}</div>
                        </div>
                      </>
                    )}
                    {tab === 2 ? (
                      <EffectPanel
                        video
                        {...{ fx, setFx, a: values, change: patch, sliders }}
                      />
                    ) : extraPanel ? (
                      advancedControls
                    ) : (
                      sliders(controls)
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {presetFrame && (
          <VideoPresets
            luts={luts}
            lutPanel={() => (
              <LutPanel
                {...{ g, luts, importCube, message }}
                set={(update) => preview(update(g))}
              />
            )}
            grade={g}
            frame={presetFrame}
            photo={photo}
            library={presetLibrary}
            preview={preview}
            finish={finishPreset}
            host={dialog.current}
          />
        )}
        {!presetFrame && !subtool && !draft && (
          <VideoTabs tab={tab}>
            {toolkit.order.map((i) => {
              const Icon = [
                Blend,
                Sun,
                Thermometer,
                Layers,
                Palette,
                Focus,
                Crop,
                StableCamera,
                Volume2,
                ArrowRightLeft,
                Activity,
              ][ids.indexOf(i)];
              const active = tab === i || (i === 1 && (tab === 3 || tab === 4));
              return (
                <button
                  key={i}
                  data-favorite={toolkit.star(i) || undefined}
                  data-tool={i === 12 ? "match" : undefined}
                  disabled={!!draft || (i === 7 && analysis !== null)}
                  aria-pressed={active}
                  className={active ? "selected" : ""}
                  data-edited={
                    i === 7
                      ? !!g.preset || !!g.cube
                      : i === 5
                        ? !!g.crop
                        : i === 6
                          ? !!g.stabilization?.power
                          : i === 8
                            ? silent ||
                              volume !== 100 ||
                              !!g.fadeIn ||
                              !!g.fadeOut
                            : i === 9
                              ? !!g.upstream?.length ||
                                !!g.downstream?.length ||
                                !!g.disabled ||
                                !!g.name
                              : i === 11
                                ? pin
                                : i === 12
                                  ? !!matchValues
                                  : i === 13
                                    ? advanced.length > 0
                                    : edited[i]
                  }
                  onClick={() => {
                    if (i === 8 && tab !== 8) syncAudio(true);
                    if (i === 7) {
                      const v = video.current;
                      if (v.readyState < 2) return;
                      v.pause();
                      split(false);
                      const frame = document.createElement("canvas");
                      frame.width = pw;
                      frame.height = ph;
                      frame
                        .getContext("2d", videoSurface)
                        .drawImage(v, 0, 0, pw, ph);
                      frameForPreset(frame);
                    } else if (i === 5) {
                      if (video.current.readyState < 2) return;
                      video.current.pause();
                      showCrop(source.current());
                    } else if (tab === i)
                      swipeControls(true)?.finish(true, true);
                    else openTool(i);
                  }}
                >
                  <Icon />
                  {tabs[i]}
                </button>
              );
            })}
          </VideoTabs>
        )}
      </div>
      {analysis !== null && (
        <div
          className="busy"
          role="dialog"
          aria-label={analysisLabel}
          aria-modal="true"
        >
          <AIProgress
            kind="process"
            label={analysisLabel}
            measured={analysis}
            cancel={stop}
          />
        </div>
      )}
      {reference.matching && (
        <div className="busy" role="dialog" aria-label="กำลังจับคู่สี">
          <AIProgress kind="process" label={reference.progress} cancel={reference.cancelMatch}/>
        </div>
      )}
      {autoBusy && (
        <div className="busy" role="dialog">
          <AIProgress
            kind="process"
            label={gradeProgress||"กำลังวิเคราะห์สี"}
            cancel={() => grading.current?.abort()}
          />
        </div>
      )}
      {progress !== null && (
        <div className="busy" role="dialog" aria-label="กำลังส่งออกวิดีโอ">
          <ExportMeter meter={exportMeter} label={exportLabel} cancel={back}/>
        </div>
      )}
      {still && (
        <ExportSheet
          capturedFrame
          batch={false}
          photos={[still]}
          pic={still}
          recipe={{ ratio: still.ratio }}
          load={loadStill}
          close={() => setStill(null)}
        />
      )}
      {sheet && progress === null && (
        <div className="back sheetBack veShade" onClick={back}>
          <div
            key={result ? "ready" : exportPage}
            className="sheet exportSheet"
            role="dialog"
            aria-label="ส่งออก"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheetHead">
              <button
                className="backToLibrary"
                aria-label={home ? "ปิด" : "กลับ"}
                onClick={back}
              >
                {home ? <X /> : <ChevronLeft />}
              </button>
              <h3>
                {result
                  ? "ไฟล์พร้อมบันทึก"
                  : home
                    ? "แชร์วิดีโอ"
                    : exportPage === "border"
                      ? "ตัวเลือกเส้นขอบ"
                      : "ส่งออกเป็น"}
              </h3>
              {!home && (
                <button
                  className="backToLibrary"
                  aria-label={
                    exportPage === "border" ? "แชร์วิดีโอพร้อมเส้นขอบ" : "เสร็จสิ้น"
                  }
                  disabled={exportPage === "border" && tooSmall}
                  onClick={exportPage === "border" ? () => start() : back}
                >
                  {exportPage === "border" ? <Share /> : <Check />}
                </button>
              )}
            </div>
            {!result && (home || exportPage === "border") && fileSummary}
            {error && <p role="alert">{error}</p>}
            {result && (
              <small>
                ตรวจแล้ว · {result.frames} เฟรม · {result.duration.toFixed(2)}{" "}
                วินาที
              </small>
            )}
            {result && <details className="exportPerf" open={monitor}>
                  <summary>เวลาส่งออก · {result.stats.path} · {(result.stats.total/1000).toFixed(2)} s</summary>
                  {result.stats.resize && <>{result.stats.resize}<br /></>}
                  {result.stats.remoteTotal>0 && <>รวมรับส่ง {(result.stats.remoteTotal/1000).toFixed(2)} s<br /></>}
                  {(1000*result.frames/result.stats.total).toFixed(1)} fps · Retry {result.stats.retries} {result.stats.reason}<br />
                  {result.stats.encoder && <>โหมดที่ขอ Decode {result.stats.decoder} · Encode {result.stats.encoder} · Queue {result.stats.queue}<br /></>}
                  {result.stats.probe && <>{result.stats.probe}<br /></>}
                  {result.stats.parallel && <>รอ Decode {Math.round(result.stats.decodeWait)} ms · รอ Encode และปิดไฟล์ {Math.round(result.stats.encodeWait)} ms<br /></>}
                  {result.stats.conversion > 0 && <>ประมวลผลรวม {Math.round(result.stats.conversion)} ms<br /></>}
                  {result.stats.render > 0 && <>ส่งงานเรนเดอร์ {Math.round(result.stats.render)} ms · GPU Direct {result.stats.uploadFrames} เฟรม<br /></>}
                  จัดเก็บในหน่วยความจำ {Math.round(result.stats.write)} ms · ตรวจไฟล์ {Math.round(result.stats.verify)} ms
                </details>}
            {result ? (
              <ExportResult
                video
                files={[result.file]}
                download={result.file}
                close={back}
                share={(files) => navigator.share({ files }).catch(() => {})}
              />
            ) : exportPage === "border" ? (
              <>
                <ExportInfo keep={keepInfo} change={setKeepInfo} />
                <FrameControls
                  src={borderPreview}
                  frame={border}
                  patch={(patch) => setBorder((old) => ({ ...old, ...patch }))}
                />
              </>
            ) : home ? (
              <>
                <div className="borderPreview">
                  <LiveFrame src={borderPreview} frame={border} />
                </div>
                <div className="destinations">
                  <button onClick={() => page("border")}>
                    <Square />
                    เส้นขอบ
                  </button>
                  <button disabled={tooSmall} onClick={() => start()}>
                    <Share />
                    แชร์
                  </button>
                  <button onClick={() => page("settings")}>
                    <Ellipsis />
                    ส่งออกเป็น
                  </button>
                </div>
                <div className="saveRow">
                  <button
                    className="exportAction"
                    disabled={tooSmall}
                    onClick={() => start()}
                  >
                    <Download />
                    บันทึกลงในอุปกรณ์
                  </button>
                  <button
                    aria-label="ตั้งค่าการส่งออก"
                    onClick={() => page("settings")}
                  >
                    <Settings />
                  </button>
                </div>
                <button className="exportAction" aria-expanded={macPanel} onClick={()=>showMac(!macPanel)}>
                  <MacIcon /> ส่งออกด้วย Mac mini
                </button>
                {macPanel && <div className="macLink">
                  <p>เปิด Chrome บน Mac ที่รัน StudioBN ที่ http://localhost:9001/?mac=1 แล้วกรอกรหัสที่แสดง</p>
                  <p>ส่งคลิปต้นฉบับพร้อมค่าปรับแต่งและ LUT ผ่านเซิร์ฟเวอร์ StudioBN ไปยัง Mac ที่จับคู่</p>
                  <input aria-label="รหัสจับคู่ Mac" placeholder="XXXX XXXX XXXX XXXX" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={19} value={pairCode} onChange={e=>setPairCode(e.target.value.toUpperCase().replace(/[\s-]/g,""))}/>
                  <button disabled={tooSmall || !/^[A-HJ-NP-Z2-9]{16}$/.test(pairCode)} onClick={()=>start(true)}>ส่งไปยัง Mac</button>
                </div>}
                <button className="exportAction" onClick={() => page("border")}>
                  <Square />
                  เพิ่มเส้นขอบและแชร์…
                </button>
                <button
                  className="exportAction"
                  onClick={() => {
                    try {
                      exportGradeCube(g);
                    } catch (err) {
                      fail(err.message);
                    }
                  }}
                >
                  <Download />
                  ส่งออกสี .cube
                </button>
                {tooSmall && (
                  <p role="alert">กรุณาเพิ่มขนาดเป้าหมายในการตั้งค่าการส่งออก</p>
                )}
              </>
            ) : (
              <>
                <label>
                  พรีเซ็ตส่งออก
                  <select
                    aria-label="พรีเซ็ตส่งออก"
                    value={profile}
                    onChange={(e) => applyProfile(e.target.value as Profile)}
                  >
                    <option disabled value="custom">
                      กำหนดเอง
                    </option>
                    {Object.entries(profiles).map(([id, x]) => (
                      <option key={id} value={id}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                </label>
                {smartEligible && (
                  <label>
                    Smart Export · ใช้ภาพเดิมเมื่อรองรับ
                    <input
                      type="checkbox"
                      checked={smart}
                      onChange={(e) => smartMode(e.target.checked)}
                    />
                  </label>
                )}
                <ExportInfo keep={keepInfo} change={setKeepInfo} />
                <label>
                  เฟรมเรต
                  <select
                    aria-label="เฟรมเรต"
                    value={fps}
                    onChange={(e) => {
                      setProfile("custom");
                      setFps(+e.target.value);
                    }}
                  >
                    <option value={0}>ตามต้นฉบับ</option>
                    {[23.976, 24, 25, 29.97, 30, 50, 59.94, 60].map((n) => (
                      <option key={n} value={n}>
                        {n} fps
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  ชนิดไฟล์
                  <select
                    aria-label="ชนิดไฟล์"
                    value={hevc ? 2 : +webm}
                    onChange={(e) => {
                      setProfile("custom");
                      container(e.target.value === "1");
                      setHevc(e.target.value === "2");
                    }}
                  >
                    <option value={0}>MP4 · H.264</option>
                    {(supportsHEVC || hevc || sourceCodec === "hevc") && (
                      <option value={2}>MP4 · HEVC/H.265</option>
                    )}
                    <option value={1}>WebM · VP9</option>
                  </select>
                </label>
                <label>
                  ความละเอียด
                  <select
                    aria-label="ความละเอียดวิดีโอ"
                    value={Math.min(max, short || max)}
                    onChange={(e) => {
                      setProfile("custom");
                      if (profile!=="custom") rate(0);
                      resolution(+e.target.value === max ? 0 : +e.target.value);
                    }}
                  >
                    {[
                      ...new Set(
                        [360, 480, 720, 1080, 2160, max].filter(
                          (s) => s <= max,
                        ),
                      ),
                    ]
                      .sort((a, b) => a - b)
                      .map((s) => (
                        <option value={s} key={s}>
                          {dimensions(cw, ch, s).join(" × ")}
                          {s === max ? " · ต้นฉบับ" : ""}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  บิตเรตวิดีโอ{!mbps && !targetMB ? " · อัตโนมัติ" : targetMB ? " · ตามขนาดไฟล์" : " · กำหนดเอง"} <output>{+effectiveRate.toFixed(2)} Mbps</output>
                </label>
                <div className="thumbOnly">
                  <ThumbRange
                    label="บิตเรต"
                    min={0.2}
                    max={60}
                    step={0.1}
                    value={+effectiveRate.toFixed(1)}
                    gradient={undefined}
                    set={(value) => {
                      setProfile("custom");
                      setTargetMB("");
                      rate(value);
                    }}
                    reset={() => {
                      setProfile("custom");
                      setTargetMB("");
                      rate(0);
                    }}
                    end={() => {}}
                  />
                </div>
                {(!!mbps || !!targetMB) && <button className="exportAction" onClick={()=>{
                  setProfile("custom"); rate(0); setTargetMB("");
                }}>ใช้บิตเรตอัตโนมัติตามความละเอียด</button>}
                <label>
                  ขนาดเป้าหมาย (MB)
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="any"
                    placeholder="อัตโนมัติ"
                    value={targetMB}
                    onChange={(e) => {
                      setProfile("custom");
                      setTargetMB(e.target.value);
                    }}
                  />
                </label>
                <small>
                  {videoLayout(w, h, border).slice(0, 2).join(" × ")} px ·{" "}
                  {smartEligible && smart ? (
                    <>
                      ประมาณ{" "}
                      {format(
                        (file.size * duration) /
                          Math.max(photo.duration, 0.001),
                      )}{" "}
                      · ขนาดจริงขึ้นกับการเข้ารหัส
                    </>
                  ) : tooSmall ? (
                    "ขนาดเล็กเกินไปสำหรับความยาวคลิป กรุณาเพิ่มขนาด"
                  ) : (
                    <>
                      ประมาณ{" "}
                      {format(
                        ((effectiveRate + 0.16) * 1e6 * duration) / 8 / 0.98,
                      )}
                      {" · "}ขนาดจริงขึ้นกับภาพและเสียง
                    </>
                  )}
                </small>

                <button
                  className="vePrimary full outline"
                  disabled={tooSmall}
                  onClick={() => start()}
                >
                  <Check />
                  เริ่มส่งออก
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </dialog>,
    document.body,
  );
}
