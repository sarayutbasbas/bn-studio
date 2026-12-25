import React, { useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Plus,
  RefreshCw,
  Share,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { PresetPreview } from "./PresetPreview";

function exportPreset(p) {
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          { name: p.name, album: p.album, settings: p.settings },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = p.name + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function PresetBrowser({
  host = null,
  album,
  setAlbum,
  groups,
  items,
  saved,
  mine,
  photo,
  fallback,
  local,
  luts,
  active, reset,
  lutPanel, exportLook,
  choose,
  selected,
  keyOf,
  save,
  update,
  remove,
  finish,
}) {
  const [editing, setEditing] = useState("");
  const adjusting =
    !!active && items.some((p) => keyOf(p) === editing && selected(p));
  const [menu, setMenu] = useState(null);
  const personal = album === "mine" || album.startsWith("user:");
  const root = album === "categories" || album === "yours";
  const title =
    album === "mine"
      ? "การตั้งค่าล่วงหน้าของผู้ใช้"
      : album === "lut"
        ? "โปรไฟล์ LUT"
        : album === "แนะนำ"
          ? "คลาสสิก"
          : album.startsWith("user:")
            ? album.slice(5)
            : album;
  const preview = (p) => p.reference?<img alt="REF" src={p.reference} style={{width:53,height:53,borderRadius:5,flex:"none",objectFit:"cover"}}/>:(
    <PresetPreview
      photo={photo}
      fallback={fallback}
      settings={p.settings}
      local={local}
      lut={luts.find((l) => l.name === local.lut)}
    />
  );
  function row(id, name, count, cover?) {
    return (
      <button
        key={id}
        className="pbGroup"
        aria-label={name}
        onClick={() => setAlbum(id)}
      >
        {cover && preview(cover)}
        <span>{name}</span>
        <small>{count}</small>
        <ChevronRight size={17} strokeWidth={3} />
      </button>
    );
  }
  return (
    <div className="pb">
      <div className="pbHead">
        {root ? (
          [
            ["categories", "หมวดหมู่"],
            ["yours", "ของคุณ"],
          ].map(([id, label]) => (
            <button
              key={id}
              aria-pressed={album === id}
              onClick={() => setAlbum(id)}
            >
              {label}
            </button>
          ))
        ) : (
          <button
            className="pbBack"
            aria-label="กลับไปยังรายการพรีเซ็ต"
            onClick={() => setAlbum(personal ? "yours" : "categories")}
          >
            <ChevronLeft strokeWidth={3} />
            <span>{title}</span>
          </button>
        )}
        {(personal || album === "yours") && (
          <button
            className="pbSave"
            aria-label="บันทึกพรีเซ็ต"
            onClick={() => save()}
          >
            <Plus size={21} />
          </button>
        )}
      </div>
      {adjusting && active}
      <div key={album} className="pbList">
        {album === "categories" ? (
          <>
            {lutPanel && row("lut", "โปรไฟล์ LUT", luts.length)}
            {groups.map(([name, entries]) =>
              row(
                name,
                name === "แนะนำ" ? "คลาสสิก" : name,
                Object.keys(entries).length,
                { settings: Object.values(entries)[0] },
              ),
            )}
          </>
        ) : album === "yours" ? (
          <>
            {row(
              "mine",
              "การตั้งค่าล่วงหน้าของผู้ใช้",
              saved.filter((p) => !p.album).length,
            )}
            {mine.map((name) =>
              row(
                "user:" + name,
                name,
                saved.filter((p) => p.album === name).length,
              ),
            )}
          </>
        ) : album === "lut" ? (
          lutPanel()
        ) : (
          <>
            {!items.length && <p>แตะ + เพื่อบันทึกพรีเซ็ตแรกของคุณ</p>}
            {items.map((p) => (
              <div className="preset" key={keyOf(p)}>
                <button
                  aria-pressed={selected(p)}
                  onClick={() =>
                    selected(p) ? setEditing(keyOf(p)) : choose(p)
                  }
                >
                  {preview(p)}
                  <span>{p.name}</span>
                  {selected(p) && (
                    <svg
                      className="amountMark"
                      viewBox="0 0 40 20"
                      aria-hidden="true"
                    >
                      <path
                        d="M3 10H37"
                        stroke="black"
                        strokeWidth="6"
                        strokeLinecap="round"
                      />
                      <path
                        d="M3 10H37"
                        stroke="white"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                      <circle
                        cx="20"
                        cy="10"
                        r="7"
                        fill="white"
                        stroke="black"
                        strokeWidth="1.5"
                      />
                      <circle cx="20" cy="10" r="3" fill="black" />
                    </svg>
                  )}
                </button>
                {p.builtin ? (
                  <button aria-label={"ส่งออก .cube "+p.name} onClick={()=>exportLook(p)}><Share /></button>
                ) : (
                  <button
                    aria-label={"ตัวเลือก " + p.name}
                    onClick={(e) =>
                      setMenu({
                        p,
                        rect: e.currentTarget.getBoundingClientRect(),
                      })
                    }
                  >
                    <Ellipsis size={21} strokeWidth={3} />
                  </button>
                )}
              </div>
            ))}
          </>
        )}
      </div>
      <div className="pbFoot maskFooter">
        {adjusting ? (
          <button aria-label="กลับไปยังพรีเซ็ต" onClick={() => setEditing("")}>
            <ChevronLeft strokeWidth={3} />
          </button>
        ) : (
          <>
            <button
              aria-label="ยกเลิกการเลือกพรีเซ็ต"
              onClick={() => finish(false)}
            >
              <X />
            </button>
            ค่าตั้งไว้
          </>
        )}
        {reset}
        <button aria-label="ใช้พรีเซ็ต" onClick={() => finish(true)}>
          <Check />
        </button>
      </div>
      {menu &&
        createPortal(
          <div
            className="pbShade"
            onClick={() => setMenu(null)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setMenu(null);
            }}
          >
            <div
              role="dialog"
              aria-label={"ค่าที่ตั้งไว้ " + menu.p.name}
              className="pbMenu"
              style={{
                bottom: Math.max(
                  10,
                  Math.min(
                    innerHeight - 390,
                    innerHeight - menu.rect.bottom + 5,
                  ),
                ),
              }}
            >
              <small>ค่าที่ตั้งไว้: {menu.p.name}</small>
              <button autoFocus onClick={() => update(menu.p)}>
                <RefreshCw />
                อัปเดตด้วยการตั้งค่าปัจจุบัน
              </button>
              <button onClick={() => save(menu.p)}>
                <Type />
                เปลี่ยนชื่อ
              </button>
              <button onClick={() => exportLook(menu.p)}><Share />ส่งออกสี .cube</button>
              <button onClick={() => exportPreset(menu.p)}>
                <Share />
                ส่งออกพรีเซ็ต .json
              </button>
              <button onClick={() => remove(menu.p)}>
                <Trash2 />
                ลบ
              </button>
            </div>
          </div>,
          host ?? document.body,
        )}
    </div>
  );
}
