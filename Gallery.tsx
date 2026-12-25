import { BatchVideo } from "./BatchVideo";
import { clock } from "./videoGrade";
import { galleryDrafts } from "./CollageDrafts";
import { useGalleryZoom } from "./galleryZoom";
import { Collage } from "./Collage";
import { LayoutGrid, Video, Image as PhotoIcon } from "lucide-react";
import { format, photoBytes, orderPhotos } from "./PhotoStorage";
import { AISettings } from "./ApiUsage";
import { About } from "./Offline";
import React, { useRef, useState, useLayoutEffect } from "react";
import {
  Check,
  Share,
  X,
  ClipboardPaste,
  SquareCheck,
  Square,
  ImagePlus,
  Minus,
  ChevronDown,
  ChevronRight,
  Trash2,
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  Images,
} from "lucide-react";
import { useGallerySwipe } from "./gallerySwipe";

declare const __STUDIO_VERSION__: string;
import { ForceUpdate } from "./ForceUpdate";
import { parse } from "exifr";

export async function captureTime(file: File, id: string) {
  if (file && !file.type.startsWith("video/")) {
    try {
      const tags = await parse(file, ["DateTimeOriginal", "CreateDate"]);
      const date = tags?.DateTimeOriginal ?? tags?.CreateDate;
      if (date instanceof Date && Number.isFinite(+date)) return +date;
    } catch {}
  }
  return file?.lastModified || Number(id.split("-")[0]) || 0;
}

const dateLabel = new Intl.DateTimeFormat("th-TH", {
  day: "numeric",
  month: "long",
  year: "numeric",
});
const orders = {
  newest: "วันที่ถ่ายล่าสุดก่อน",
  oldest: "วันที่ถ่ายเก่าสุดก่อน",
  largest: "ใช้พื้นที่มากไปน้อย",
  smallest: "ใช้พื้นที่น้อยไปมาก",
};
const filters = {
  all: "ทั้งหมด",
  photo: "รูปภาพ",
  video: "วิดีโอ",
  collage: "ต่อภาพ",
};
const kind = (p) =>
  p.video ? "video" : p.draft || p.collage ? "collage" : "photo";
export const matchesTab = (p, filter) =>
  filter === "all" || kind(p) === filter || (filter === "collage" && p.collage);
function MediaBadge({ p }) {
  const label = p.draft
    ? p.hasVideo
      ? "แบบร่างต่อภาพวิดีโอ"
      : "แบบร่างต่อภาพรูปภาพ"
    : p.video
      ? p.edited
        ? "แก้ไขวิดีโอ"
        : "วิดีโอ"
      : p.edited
        ? "แก้ไขภาพ"
        : filters[kind(p)];
  return (
    <span
      className={p.draft ? "draftBadge" : "mediaBadge"}
      data-kind={kind(p)}
      aria-label={label}
    >
      {p.draft ? (
        <>
          {p.hasVideo ? <Video size={13} /> : <PhotoIcon size={13} />}
          ร่าง
        </>
      ) : (
        <>
          {p.edited ? (
            <svg
              className="photoEdited"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M8 19H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3" />
              {p.video ? (
                <path d="M7 7v7l5-3.5Z" />
              ) : (
                <>
                  <circle cx="7" cy="8" r="1.2" />
                  <path d="m3 17 6-5 2 2" />
                </>
              )}
              <path d="m11 22 1-4 8-8 3 3-8 8Z" />
            </svg>
          ) : p.video ? (
            <Video size={13} />
          ) : p.collage ? (
            <LayoutGrid size={13} />
          ) : (
            <PhotoIcon size={13} />
          )}
          {p.video && clock(p.duration)}
        </>
      )}
    </span>
  );
}
const columnKey = "StudioBN.gallery.columns";
// Each row updates independently. A scroll no longer rebuilds the entire gallery.
const rowVisibility = new WeakMap<Element, (near: boolean) => void>();
function PhotoRow({
  virtual,
  children,
}: {
  virtual: boolean;
  children: (visible: boolean) => React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    rowVisibility.set(el, setNear);
    return () => {
      rowVisibility.delete(el);
    };
  }, []);
  return (
    <div className="photoRow" ref={ref}>
      {children(!virtual || near)}
    </div>
  );
}
export function Gallery({
  pasteClips,
  luts,
  load,
  save,
  memory,
  photos,
  open,
  add,
  share,
  remove,
  visible,
  filter,
  setFilter,
  sortMode,
  sort,
}) {
  const [batchVideos, batch] = useState<any[]>([]);
  const [collage, setCollage] = useState<boolean | string>(false);

  const sortMenu = useRef<HTMLDivElement>(null);
  const bySize = sortMode === "largest" || sortMode === "smallest";
  const [selecting, setSelecting] = useState(false);
  const [selected, pick] = useState<string[]>([]);
  const page = useRef<HTMLDivElement>(null),
    grid = useRef<HTMLDivElement>(null);
  const { count, block, handlers } = useGalleryZoom(
    page,
    grid,
    visible,
    columnKey,
    6,
  );
  const [collapsedDays, collapseDays] = useState(new Set<string>());
  const scroll = useRef(0);
  useLayoutEffect(() => {
    if (visible) page.current!.scrollTop = scroll.current;
  }, [visible]);

  function switchTab(id: string) {
    if (filter === id) return;
    setFilter(id);
    page.current.scrollTop = scroll.current = 0;
  }
  useGallerySwipe(page, visible, selected, pick, setSelecting, block);
  const [drafts, setDrafts] = useState<any[]>([]);
  React.useEffect(() => {
    if (!visible || collage) return;
    let live = true;
    galleryDrafts()
      .then((rows) => {
        if (live) setDrafts(rows);
      })
      .catch(console.error);
    return () => {
      live = false;
    };
  }, [visible, collage]);
  const sorted = React.useMemo(
    () =>
      drafts.length ? orderPhotos([...photos, ...drafts], sortMode) : photos,
    [photos, drafts, sortMode],
  );
  const list = React.useMemo(
    () =>
      filter === "all" ? sorted : sorted.filter((p) => matchesTab(p, filter)),
    [filter, sorted],
  );
  const days = React.useMemo(() => {
    const groups = new Map<string, typeof photos>();
    if (visible)
      for (const photo of list) {
        const day = bySize
          ? orders[sortMode]
          : photo.captured
            ? dateLabel.format(photo.captured)
            : "ไม่ทราบวันที่";
        if (!groups.has(day)) groups.set(day, []);
        groups.get(day).push(photo);
      }
    return groups;
  }, [list, visible, sortMode]);
  // Preserve button geometry and swipe targets even when images are unmounted.
  const virtual =
    visible && list.length > 120 && typeof IntersectionObserver !== "undefined";

  useLayoutEffect(() => {
    if (!virtual) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!active) return;
        for (const entry of entries)
          rowVisibility.get(entry.target)?.(entry.isIntersecting);
      },
      { root: page.current, rootMargin: "800px 0px" },
    );
    page
      .current!.querySelectorAll(".photoRow")
      .forEach((row) => observer.observe(row));
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [virtual, days, count, collapsedDays]);
  const chosen = React.useMemo(() => new Set(selected), [selected]);
  if (!visible) return <div hidden className="galleryPage" ref={page} />;
  const rows = [];
  for (const [day, items] of days) {
    const more = items.length > count * 2,
      full = bySize || !collapsedDays.has(day);
    const picked = selecting
      ? items.reduce((n, p) => n + Number(chosen.has(p.id)), 0)
      : 0;
    rows.push(
      <div key={day} data-day={day} className="photoDay">
        {selecting && !bySize && (
          <button
            aria-label={"เลือกทั้งวัน " + day}
            aria-pressed={
              picked === items.length ? true : picked ? "mixed" : false
            }
            onClick={() => {
              if (more && !full && picked !== items.length)
                collapseDays((previous) => {
                  const next = new Set(previous);
                  next.delete(day);
                  return next;
                });
              const next = new Set(selected);
              for (const p of items)
                if (picked === items.length) next.delete(p.id);
                else next.add(p.id);
              pick([...next]);
            }}
          >
            {picked === items.length ? (
              <SquareCheck />
            ) : picked ? (
              <Minus />
            ) : (
              <Square />
            )}
          </button>
        )}
        <span>{day}</span>
        {more && !bySize ? (
          <button
            className="expandDay"
            aria-label={(full ? "ย่อ " : "ขยาย ") + day}
            aria-expanded={full}
            onClick={() => {
              const next = new Set(collapsedDays);
              if (full) next.add(day);
              else next.delete(day);
              collapseDays(next);
            }}
          >
            {items.length}
            {full ? <ChevronDown /> : <ChevronRight />}
          </button>
        ) : (
          <div className="dayCount">{items.length}</div>
        )}
      </div>,
    );
    for (let i = 0; i < items.length && (full || i < count * 2); i += count) {
      const row = items.slice(i, i + count);
      rows.push(
        <PhotoRow key={day + ":" + i} virtual={virtual}>
          {(near) => (
            <>
              {row.map((p) => {
                const ratio = p.aspect || p.width / p.height || 1;
                return (
                  <button
                    key={p.id}
                    data-tile={p.id}
                    onContextMenu={(e) => e.preventDefault()}
                    aria-pressed={selecting ? chosen.has(p.id) : undefined}
                    aria-label={p.name}
                    aria-description={p.edited ? "แต่งแล้ว" : undefined}
                    style={{ flex: ratio, aspectRatio: String(ratio) }}
                    onClick={() => {
                      if (performance.now() > block.current)
                        selecting
                          ? pick((ids) =>
                              ids.includes(p.id)
                                ? ids.filter((id) => id !== p.id)
                                : [...ids, p.id],
                            )
                          : p.draft
                            ? setCollage(p.draft)
                            : open(p);
                    }}
                  >
                    {near && (
                      <img
                        decoding="async"
                        loading={virtual ? "eager" : "lazy"}
                        draggable={false}
                        alt=""
                        src={p.src}
                      />
                    )}
                    <MediaBadge p={p} />
                    {p.videoRecovery && (
                      <span className="recoveryFlag">กู้คืนได้</span>
                    )}
                    {selecting && chosen.has(p.id) && (
                      <Check className="photoCheck" size={18} />
                    )}
                    <b className="photoBytes">
                      {format(photoBytes(p) ?? undefined)}
                    </b>
                  </button>
                );
              })}
              {row.length < count && (
                <div style={{ flex: count - row.length }} />
              )}
            </>
          )}
        </PhotoRow>,
      );
    }
  }
  return (
    <div
      onScroll={(e) => {
        scroll.current = e.currentTarget.scrollTop;
      }}
      data-columns={count}
      className="galleryPage"
      ref={page}
      {...handlers}
    >
      {batchVideos.length > 0 && (
        <BatchVideo
          items={batchVideos}
          luts={luts}
          load={load}
          close={() => batch([])}
        />
      )}
      <div className="galleryHead">
        <div>
          <strong>BN</strong>
          <div className="galleryUtilities">
            {!selecting && (
              <button className="coLaunch" onClick={() => setCollage(true)}>
                <LayoutGrid />
                ต่อภาพ
              </button>
            )}
            {collage && (
              <Collage
                luts={luts}
                draftId={typeof collage === "string" ? collage : undefined}
                photos={photos}
                load={load}
                save={save}
                close={() => setCollage(false)}
              />
            )}
            {!selecting && <About memory={memory} />}
            {selecting ? (
              <button
                className="cancelSelection"
                aria-label="ยกเลิกการเลือก"
                onClick={() => {
                  pick([]);
                  setSelecting(false);
                }}
              >
                <X />
              </button>
            ) : (
              <>
                <ForceUpdate />
                <AISettings />
              </>
            )}
          </div>
        </div>
        <div className="galleryToolbar">
          {selecting ? (
            <>
              <button
                className="selectAllPhotos"
                onClick={() =>
                  pick(
                    selected.length === list.length
                      ? []
                      : list.map((p) => p.id),
                  )
                }
              >
                {selected.length === list.length ? (
                  <SquareCheck />
                ) : selected.length ? (
                  <Minus />
                ) : (
                  <Square />
                )}
                {selected.length === list.length ? "ล้างทั้งหมด" : "เลือกทั้งหมด"}
              </button>
              <output className="selectionTitle">
                เลือก {selected.length} แล้ว
              </output>
            </>
          ) : (
            <>
              <h2>
                {filter !== "all"
                  ? filters[filter]
                  : photos.some((p) => p.video)
                    ? "สื่อทั้งหมด"
                    : "ภาพถ่ายทั้งหมด"}{" "}
                <span>{list.length}</span>
              </h2>
              {!!list.length && (
                <button
                  aria-label="เลือกภาพ"
                  aria-pressed={selecting}
                  onClick={() => {
                    pick([]);
                    setSelecting(!selecting);
                  }}
                >
                  <SquareCheck />
                </button>
              )}
              <button
                aria-label="เรียงรูป"
                aria-haspopup="dialog"
                popoverTarget="gallery-sort"
                onClick={(event) => {
                  const anchor = event.currentTarget.getBoundingClientRect();
                  const menu = sortMenu.current;
                  if (menu) {
                    menu.style.top = anchor.bottom + 5 + "px";
                    menu.style.right =
                      Math.max(8, window.innerWidth - anchor.right) + "px";
                  }
                }}
              >
                {sortMode === "oldest" || sortMode === "smallest" ? (
                  <ArrowUpWideNarrow />
                ) : (
                  <ArrowDownWideNarrow />
                )}
              </button>
              <div
                ref={sortMenu}
                id="gallery-sort"
                popover="auto"
                role="dialog"
                className="galleryMenu gallerySort"
                aria-label="เรียงรูป"
              >
                <div>
                  <h3>เรียงรูป</h3>
                  <button
                    className="popupClose"
                    aria-label="ปิด"
                    onClick={() => sortMenu.current?.hidePopover()}
                  >
                    <X />
                  </button>
                </div>
                {Object.entries(orders).map(([mode, label]) => (
                  <button
                    key={mode}
                    aria-pressed={sortMode === mode}
                    onClick={() => {
                      sortMenu.current?.hidePopover();
                      sort(mode);
                      page.current.scrollTop = 0;
                      scroll.current = 0;
                    }}
                  >
                    {label}
                    {sortMode === mode && <Check />}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="galleryTabs" role="group" aria-label="ประเภทสื่อ">
          {Object.entries(filters).map(([id, label]) => (
            <button
              key={id}
              disabled={selecting}
              aria-pressed={id === filter}
              onClick={() => switchTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <div ref={grid}>{rows}</div>
      ) : (
        <div className="emptyGallery">
          <Images size={46} />
          {filter === "all" ? (
            <>
              <h2>ยังไม่มีภาพในคลัง</h2>แตะปุ่มเพิ่มรูปเพื่อนำเข้าภาพหรือวิดีโอ
            </>
          ) : (
            <>
              <h2>ไม่พบ{filters[filter]}</h2>
              <button onClick={() => setFilter("all")}>แสดงทั้งหมด</button>
            </>
          )}
        </div>
      )}
      {selecting ? (
        <>
          <button
            className="addPhoto sharePhotos"
            disabled={
              !selected.length ||
              list.some((p) => p.draft && chosen.has(p.id)) ||
              new Set(
                list.filter((p) => chosen.has(p.id)).map((p) => !!p.video),
              ).size > 1
            }
            aria-label={
              list.some((p) => chosen.has(p.id) && p.video)
                ? "ส่งออกวิดีโอที่เลือก"
                : "แชร์รูปที่เลือก"
            }
            onClick={() => {
              const items = list.filter((p) => chosen.has(p.id));
              if (items[0]?.video) batch(items);
              else share(items);
            }}
          >
            <Share />
          </button>
          {pasteClips && selected.length>0 &&
            list.filter(p=>chosen.has(p.id)&&p.video&&!p.draft).length===selected.length &&
            <button className="addPhoto pasteVideos" onClick={async()=>{
              if(await pasteClips(list.filter(p=>chosen.has(p.id)))){
                pick([]);
                setSelecting(false);
              }
            }}>
              <ClipboardPaste size={20}/>วางพรีเซ็ต
            </button>}
          <button
            disabled={!selected.length}
            className="addPhoto deletePhotos"
            aria-label="ลบรูปที่เลือก"
            onClick={async () => {
              if (await remove(list.filter((p) => chosen.has(p.id)))) {
                setDrafts((old) => old.filter((p) => !chosen.has(p.id)));
                pick([]);
                setSelecting(false);
              }
            }}
          >
            <Trash2 />
          </button>
        </>
      ) : (
        <button
          className="addPhoto"
          aria-label="เพิ่มรูป"
          onClick={() => {
            setSelecting(false);
            add();
          }}
        >
          <ImagePlus size={27} />
        </button>
      )}
      <span className="galleryVersion">v{__STUDIO_VERSION__}</span>
    </div>
  );
}
