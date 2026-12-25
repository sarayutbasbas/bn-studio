import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AdvancedColor, useColorGlass } from "./AdvancedColor";
import { MatchPicker } from "./MatchPicker";
import {
  matchDefaults,
  matchGrade,
  matchScore,
  swatch,
  type MatchPair,
} from "./colorMatch";
import { captureMatch, matchScenes } from "./matchScene";
import { filmDefaults } from "./filmSettings";
import {
  MAX_NODES,
  expandMatch,
  nodes as listNodes,
  type ColorNode,
} from "./gradeStack";
import { colors, light } from "./adjustmentControls";
import {
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Copy,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import "./photoColor.css";

const tabs = ["โหนดสี", "Color Match", "วงล้อสี", "HSL", "เคิร์ฟสี", "แปลงสี"];
const modes = [
  "Natural",
  "Cinematic",
  "Exact Match",
  "Portrait",
  "Color Only",
  "Light Only",
];
const fields = [
  ["matchStrength", "ความเข้ม Color Match"],
  ["matchLight", "จับคู่แสง"],
  ["matchColor", "จับคู่สี"],
  ["cm106", "คอนทราสต์"],
  ["cm107", "ความอิ่มสี"],
  ["cm108", "สมดุลสีขาว"],
  ["cm109", "เงา"],
  ["cm110", "โทนกลาง"],
  ["cm111", "ไฮไลต์"],
  ["cm101", "ปกป้องสีผิว"],
  ["cm102", "ปกป้องสีขาว"],
  ["cm103", "ปกป้องไฮไลต์"],
  ["cm104", "ปกป้องเงา"],
];
type PhotoNode = ColorNode & {
  reference?: string;
  original?: string;
  baseFit?: number[];
  pairs?: MatchPair[];
};
const empty: PhotoNode = { global: {} };
function refine(node: PhotoNode, pairs: MatchPair[]) {
  const regions = pairs.filter((pair) => pair.regionFit && pair.weight);
  const sum = regions.reduce((n, p) => n + p.weight, 0);
  const global = { ...node.global };
  for (let k = 13; k <= 75; k++) {
    const key = "cm" + k;
    global[key] = node.baseFit[k - 13];
    if (sum) {
      const goal =
        regions.reduce((n, p) => n + p.regionFit[key] * p.weight, 0) / sum;
      global[key] += (goal - global[key]) * Math.min(0.5, sum / 200);
    }
  }
  global.anchor0 = global.cm13;
  global.cm119 = pairs.length;
  pairs.forEach(({ source, target, weight }, j) =>
    [...source, ...target, weight / 100].forEach(
      (v, k) => (global["cm" + (120 + j * 7 + k)] = v),
    ),
  );
  return { global, pairs };
}
async function restore(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return captureMatch(image);
}
function Wheels({ values, patch, sliders }) {
  const [index, select] = useState(0);
  const key = "wheel" + "LMGO"[index];
  const x = values[key + "X"] || 0,
    y = values[key + "Y"] || 0;
  function move(e) {
    const b = e.currentTarget.getBoundingClientRect();
    const u = ((e.clientX - b.left) * 2) / b.width - 1,
      v = 1 - ((e.clientY - b.top) * 2) / b.height;
    const k = 100 / Math.max(1, Math.hypot(u, v));
    patch(
      { [key + "X"]: Math.round(u * k), [key + "Y"]: Math.round(v * k) },
      true,
    );
  }
  return (
    <>
      <div className="pcStrip">
        {["Lift", "Gamma", "Gain", "Offset"].map((name, i) => (
          <button
            key={name}
            aria-pressed={i === index}
            onClick={() => select(i)}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        className="pcWheel"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.stopPropagation();
            move(e);
          }
        }}
        onDoubleClick={() => patch({ [key + "X"]: 0, [key + "Y"]: 0 })}
      >
        <i style={{ left: 50 + x / 2 + "%", top: 50 - y / 2 + "%" }} />
      </div>
      {sliders([
        [key + "V", "ระดับ"],
        [key + "X", "ฟ้า ↔ แดง"],
        [key + "Y", "น้ำเงิน ↔ เขียว"],
      ])}
    </>
  );
}
const noNodes: PhotoNode[] = [];
export function PhotoColor({
  nodes = noNodes,
  canvas,
  save,
  slider,
  ask,
  notify,
  active,
  children,
  actions,
}: {
  nodes?: PhotoNode[];
  canvas: any;
  save: any;
  slider: any;
  ask: any;
  notify: any;
  active: boolean;
  children: React.ReactNode;
  actions: any;
}) {
  const [tab, setTab] = useState(-1),
    [selected, select] = useState(0),
    [picking, pick] = useState(false);
  const [mode, setMode] = useState(0),
    [loading, wait] = useState(false);
  const [picker, choose] = useState<{
    images: HTMLCanvasElement[];
    region: boolean;
  }>();
  const [report, score] = useState<{
    nodes: PhotoNode[];
    index: number;
    text: string;
  }>();
  const file = useRef<HTMLInputElement>(null);
  const i = Math.min(selected, Math.max(0, nodes.length - 1)),
    node = nodes[i] || empty;
  const values = { ...filmDefaults, nodeOpacity: 100, ...node.global };
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), [nodes]);
  async function inspect(action: string) {
    try {
      const ref = await restore(node.reference);
      if (action === "score") {
        const r = matchScore(captureMatch(canvas.current), ref, []);
        score({
          nodes,
          index: i,
          text:
            "ความใกล้เคียงทางสถิติ " +
            r.overall +
            "% · แสง " +
            r.light +
            "% · สี " +
            r.color +
            "% · คอนทราสต์ " +
            r.contrast +
            "%" +
            (r.skin == null ? "" : " · ผิว " + r.skin + "%"),
        });
      } else
        choose({
          images: [ref, await restore(node.original)],
          region: action === "region",
        });
    } catch {
      notify("อ่านภาพอ้างอิงไม่ได้");
    }
  }
  function split() {
    const result = expandMatch({ ...nodes[0], downstream: nodes.slice(1) }, i);
    if (!result) return notify("ต้องมีที่ว่างเพิ่มอีก 5 โหนด");
    const parts = listNodes(result).slice(i, i + 6);
    commit([...nodes.slice(0, i), ...parts, ...nodes.slice(i + 1)]);
    open(0);
  }
  useEffect(() => {
    if (!active) {
      pick(false);
      request.current?.abort();
    }
  }, [active]);
  function commit(next: ColorNode[], group = false) {
    request.current?.abort();
    save({ photoNodes: next.length ? next : undefined }, group);
  }
  function update(data: Partial<PhotoNode>, group = false) {
    const next = nodes.slice();
    next[i] = { ...node, ...data };
    commit(next, group);
  }
  function patch(p, group = false) {
    update({ global: { ...node.global, ...p } }, group);
  }
  function append(n: PhotoNode) {
    if (nodes.length >= MAX_NODES)
      return notify("เพิ่มได้สูงสุด " + MAX_NODES + " โหนด");
    select(nodes.length);
    commit([...nodes, n]);
  }
  function open(t: number) {
    setTab(t);
    pick(t === 3);
  }
  const glass = useColorGlass(
    active && picking,
    () => canvas.current,
    (p) => {
      pick(false);
      patch(p);
    },
    () => notify("ดูดสีไม่ได้"),
  );
  const sliders = (arr) =>
    arr.map((s) =>
      slider(
        s,
        values,
        patch,
        0,
        { ...filmDefaults, ...matchDefaults, nodeOpacity: 100 }[s[0]],
      ),
    );
  async function match(f: File) {
    if (!f || loading) return;
    const ctrl = (request.current = new AbortController());
    wait(true);
    try {
      const source = captureMatch(canvas.current);
      const bitmap = await createImageBitmap(f);
      const ref = document.createElement("canvas");
      try {
        const k = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
        ref.width = Math.max(1, Math.round(bitmap.width * k));
        ref.height = Math.max(1, Math.round(bitmap.height * k));
        ref.getContext("2d").drawImage(bitmap, 0, 0, ref.width, ref.height);
      } finally {
        bitmap.close();
      }
      ctrl.signal.throwIfAborted();
      const maps = await matchScenes([source, ref], ctrl.signal).catch(
        () => [],
      );
      ctrl.signal.throwIfAborted();
      const global = { ...matchGrade(source, ref, maps), cm105: mode };
      append({
        global,
        reference: ref.toDataURL("image/jpeg", 0.93),
        original: source.toDataURL("image/jpeg", 0.93),
        baseFit: Array.from({ length: 63 }, (_, k) => global["cm" + (13 + k)]),
        name: "Match · " + f.name.replace(/\.[^.]+$/, "").slice(0, 24),
      });
    } catch {
      if (!ctrl.signal.aborted) notify("จับคู่สีไม่ได้ ลองใช้รูปอื่น");
    } finally {
      if (request.current === ctrl) {
        wait(false);
        request.current = null;
      }
    }
  }
  function shift(d: number) {
    const next = nodes.slice();
    next.splice(i, 1);
    next.splice(i + d, 0, node);
    select(i + d);
    commit(next);
  }
  const matched = node.global.cm12 === 2 && !node.global.cm112;
  const pairs = node.pairs || [];
  return (
    <>
      {tab < 0 && actions(() => open(3))}
      <div className="photoColor">
        <div className="pcStrip">
          {tabs.map((t, j) => (
            <button
              key={t}
              aria-pressed={j === tab}
              onClick={() => open(tab === j ? -1 : j)}
            >
              {t}
            </button>
          ))}
        </div>
        {tab >= 0 && (
          <>
            <div className="pcStrip">
              <button onClick={() => open(-1)}>สีหลัก</button>
              {nodes.map((n, j) => (
                <button
                  key={j}
                  aria-pressed={i === j}
                  onClick={() => {
                    select(j);
                    pick(false);
                  }}
                >
                  {n.disabled ? "○ " : ""}
                  {j + 1} · {n.name || "โหนด"}
                </button>
              ))}
              <button
                aria-label="เพิ่มโหนดสี"
                onClick={() => append({ global: {} })}
              >
                <Plus />
              </button>
            </div>
            {tab === 0 && (
              <>
                {nodes.length > 0 && (
                  <>
                    <div className="pcStrip">
                      <input
                        aria-label="ชื่อโหนด"
                        placeholder={"โหนด " + (i + 1)}
                        value={node.name || ""}
                        maxLength={40}
                        onChange={(e) => update({ name: e.target.value }, true)}
                      />
                      <button
                        aria-label="เปิดปิดโหนด"
                        onClick={() => update({ disabled: !node.disabled })}
                      >
                        {node.disabled ? <EyeOff /> : <Eye />}
                      </button>
                      <button
                        aria-label="เลื่อนโหนดไปก่อนหน้า"
                        disabled={!i}
                        onClick={() => shift(-1)}
                      >
                        <ChevronLeft />
                      </button>
                      <button
                        aria-label="เลื่อนโหนดไปถัดไป"
                        disabled={i === nodes.length - 1}
                        onClick={() => shift(1)}
                      >
                        <ChevronRight />
                      </button>
                      <button
                        aria-label="ทำสำเนาโหนด"
                        onClick={() => append({ ...node })}
                      >
                        <Copy />
                      </button>
                      <button
                        aria-label="รีเซ็ตโหนด"
                        onClick={() =>
                          update({
                            global: {},
                            reference: undefined,
                            original: undefined,
                            pairs: undefined,
                            baseFit: undefined,
                          })
                        }
                      >
                        <RotateCcw />
                      </button>
                      <button
                        aria-label="ลบโหนด"
                        onClick={async () => {
                          if (
                            await ask({
                              title: "ลบโหนดสี",
                              message: "ลบโหนดนี้ออกจากรูปหรือไม่?",
                            })
                          )
                            commit(nodes.filter((_, j) => j !== i));
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                    {sliders([["nodeOpacity", "ความเข้มโหนด", 0, 100]])}
                  </>
                )}
                {sliders([
                  ["protectSkin", "ปกป้องสีผิว", 0, 100],
                  ["skinRange", "ช่วงสีผิว", 0, 100],
                  ["recoverLights", "กู้รายละเอียดไฮไลต์", 0, 100],
                  ...light,
                  ...colors,
                ])}
              </>
            )}
            {tab === 1 && (
              <>
                <div className="pcStrip">
                  <input
                    hidden
                    ref={file}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) match(f);
                    }}
                  />
                  <button
                    onClick={() =>
                      loading ? request.current?.abort() : file.current.click()
                    }
                  >
                    {loading ? "กำลังจับคู่ · ยกเลิก" : "เพิ่มโหนดจาก REF"}
                  </button>
                  <select
                    aria-label="โหมดจับคู่สี"
                    value={matched ? (node.global.cm105 ?? 0) : mode}
                    onChange={(e) => {
                      setMode(+e.target.value);
                      if (matched) patch({ cm105: +e.target.value });
                    }}
                  >
                    {modes.map((name, j) => (
                      <option key={name} value={j}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                {matched && node.reference && (
                  <>
                    <div className="pcStrip">
                      <img
                        src={node.reference}
                        alt="REF"
                        width={44}
                        height={36}
                      />
                      <button
                        disabled={pairs.length >= 10}
                        onClick={() => inspect("point")}
                      >
                        จับคู่จุด
                      </button>
                      <button
                        disabled={pairs.length >= 10}
                        onClick={() => inspect("region")}
                      >
                        เลือกพื้นที่
                      </button>
                      <button onClick={() => inspect("score")}>วัดผล</button>
                      <button onClick={split}>แยก 6 โหนด</button>
                    </div>
                    {report?.nodes === nodes && report.index === i && (
                      <small>{report.text}</small>
                    )}
                    {picker &&
                      createPortal(
                        <MatchPicker
                          {...picker}
                          close={(p) => {
                            choose(undefined);
                            if (p) update(refine(node, [...pairs, p]));
                          }}
                        />,
                        document.body,
                      )}
                    {pairs.map((pair, j) => (
                      <div key={j} className="pcPair">
                        <button
                          aria-label={"ลบคู่สี " + (j + 1)}
                          onClick={() =>
                            update(
                              refine(
                                node,
                                pairs.filter((_, k) => j !== k),
                              ),
                            )
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                        <i style={{ background: swatch(pair.source) }} />
                        <i style={{ background: swatch(pair.target) }} />
                        {slider(
                          [
                            "weight",
                            (pair.region ? "พื้นที่ " : "จุด ") + (j + 1),
                            0,
                            100,
                          ],
                          pair,
                          ({ weight }, group) =>
                            update(
                              refine(
                                node,
                                pairs.map((p, k) =>
                                  k === j ? { ...p, weight } : p,
                                ),
                              ),
                              group,
                            ),
                          0,
                          100,
                        )}
                      </div>
                    ))}
                  </>
                )}
                {matched && sliders(fields.map((s) => [...s, 0, 100]))}
              </>
            )}
            {tab === 2 && <Wheels {...{ values, patch, sliders }} />}
            {tab >= 3 && (
              <AdvancedColor
                mode={tab === 5 ? 0 : tab - 2}
                a={values}
                patch={patch}
                picking={picking}
                pick={pick}
                sliders={sliders}
              />
            )}
            {active &&
              picking &&
              canvas.current &&
              createPortal(
                <div
                  className="pcSampler"
                  {...glass.handlers}
                  onPointerDown={(e) =>
                    e.currentTarget.setPointerCapture(e.pointerId)
                  }
                >
                  {glass.overlay}
                </div>,
                canvas.current.parentElement,
              )}
          </>
        )}
      </div>
      {tab < 0 && children}
    </>
  );
}
