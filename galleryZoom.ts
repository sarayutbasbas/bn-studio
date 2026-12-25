import React, { useState, useLayoutEffect, useRef } from "react";
const sizes = [2, 3, 4, 6, 8, 10];

export function useGalleryZoom(
  page: React.RefObject<HTMLDivElement | null>,
  grid: React.RefObject<HTMLDivElement | null>,
  visible: boolean,
  columnKey: string,
  initialCount: number,
) {
  const [level, setLevel] = useState(() => {
    try {
      const saved = sizes.indexOf(Number(localStorage.getItem(columnKey)));
      if (saved >= 0) return saved;
    } catch {
      /* Storage may be disabled. */
    }
    return sizes.indexOf(initialCount);
  });
  const pinch = useRef<{
      distance: number;
      factor: number;
      tile?: HTMLElement;
      day?: HTMLElement;
      fraction: number;
    } | null>(null),
    previousRects = useRef(new Map<string, DOMRect>()),
    block = useRef(0),
    anchor = useRef<{
      id: string;
      y: number;
      fraction: number;
      day?: HTMLElement;
      dayY?: number;
    } | null>(null);
  const count = sizes[level];
  useLayoutEffect(() => {
    const root = page.current;
    if (!root || !visible) return;
    function preventPan(e: TouchEvent) {
      if (pinch.current && e.cancelable) e.preventDefault();
    }
    root.addEventListener("touchmove", preventPan, { passive: false });
    return () => {
      pinch.current = null;
      root.removeEventListener("touchmove", preventPan);
    };
  }, [visible]);
  // Rows are ordered vertically. Only measure tiles around the viewport.
  function visibleTiles() {
    const rows = grid.current!.children;
    let lo = 0,
      hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].getBoundingClientRect().bottom < -100) lo = mid + 1;
      else hi = mid;
    }
    const tiles: HTMLElement[] = [];
    for (let i = lo; i < rows.length; i++) {
      const row = rows[i] as HTMLElement;
      if (row.getBoundingClientRect().top > innerHeight + 100) break;
      if (row.dataset.day) tiles.push(row);
      else tiles.push(...row.querySelectorAll<HTMLElement>("[data-tile]"));
    }
    return tiles;
  }
  function finishZoom(cancel = false) {
    const gesture = pinch.current;
    if (!gesture || !grid.current) return;
    pinch.current = null;
    block.current = performance.now() + 320;
    const { factor, tile, day, fraction } = gesture;
    const n = cancel
      ? level
      : factor > 1.14
        ? level - 1
        : factor < 0.88
          ? level + 1
          : level;
    const gridEl = grid.current;
    const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (n === level || !sizes[n]) {
      const transform = gridEl.style.transform;
      gridEl.style.transform = "";
      if (motion && transform)
        gridEl.animate([{ transform }, { transform: "none" }], {
          duration: 160,
          easing: "ease-out",
        });
      return;
    }
    if (motion)
      for (const el of visibleTiles())
        previousRects.current.set(
          el.dataset.tile ?? "day:" + el.dataset.day,
          el.getBoundingClientRect(),
        );
    if (tile || day) {
      const rect = (tile ?? day)!.getBoundingClientRect();
      anchor.current = {
        id: tile?.dataset.tile ?? "",
        y: rect.top + fraction * rect.height,
        fraction,
        day,
        dayY: day?.getBoundingClientRect().top,
      };
    }
    gridEl.style.transform = "";
    setLevel(n);
    try {
      localStorage.setItem(columnKey, String(sizes[n]));
    } catch {
      /* Keep the session selection even without persistent storage. */
    }
  }
  useLayoutEffect(() => {
    const a = anchor.current;
    if (a && page.current) {
      const el = page.current.querySelector<HTMLElement>(
        '[data-tile="' + CSS.escape(a.id) + '"]',
      );
      const rect = el?.getBoundingClientRect();
      if (rect)
        page.current.scrollTop += rect.top + rect.height * a.fraction - a.y;
      else if (a.day && a.dayY != null)
        page.current.scrollTop += a.day.getBoundingClientRect().top - a.dayY;
    }
    anchor.current = null;
    const old = previousRects.current;
    if (grid.current && old.size) {
      const frames = visibleTiles().map((el) => ({
        el,
        rect: el.getBoundingClientRect(),
        from: old.get(el.dataset.tile ?? "day:" + el.dataset.day),
      }));
      for (const { el, rect, from } of frames) {
        const start =
          from && rect.width && rect.height
            ? {
                transformOrigin: "0 0",
                transform: `translate(${from.left - rect.left}px,${from.top - rect.top}px) scale(${from.width / rect.width},${from.height / rect.height})`,
              }
            : { opacity: 0 };
        el.animate(
          [start, { transformOrigin: "0 0", transform: "none", opacity: 1 }],
          { duration: 225, easing: "cubic-bezier(.2,.7,.25,1)" },
        );
      }
    }
    old.clear();
  }, [level]);
  return {
    count,
    block,
    handlers: {
      onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => {
        if (!e.currentTarget.contains(e.target as Node)) return;
        const root = grid.current;
        if (!root || e.touches.length !== 2 || pinch.current) return;
        root
          .getAnimations({ subtree: true })
          .forEach((animation) => animation.cancel());
        const [a, b] = Array.from(e.touches);
        const x = (a.clientX + b.clientX) / 2,
          y = (a.clientY + b.clientY) / 2;
        const bounds = root.getBoundingClientRect();
        root.style.transformOrigin = `${x - bounds.left}px ${y - bounds.top}px`;
        const hit = document.elementFromPoint(x, y);
        const tile = hit?.closest<HTMLElement>("[data-tile]") ?? undefined;
        let day = hit?.closest<HTMLElement>(".photoRow,.photoDay") ?? undefined;
        while (day && !day.dataset.day)
          day = day.previousElementSibling as HTMLElement;
        const rect = (tile ?? day)?.getBoundingClientRect();
        pinch.current = {
          distance: Math.max(
            1,
            Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
          ),
          factor: 1,
          tile,
          day,
          fraction: rect ? (y - rect.top) / rect.height : 0,
        };
      },
      onTouchMove: (e: React.TouchEvent<HTMLDivElement>) => {
        const gesture = pinch.current;
        if (!gesture || !grid.current || e.touches.length !== 2) return;
        const [a, b] = Array.from(e.touches);
        gesture.factor =
          Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) /
          gesture.distance;
        const scale = Math.max(
          count / (sizes[level + 1] ?? count),
          Math.min(count / (sizes[level - 1] ?? count), gesture.factor),
        );
        grid.current.style.transform = `scale(${scale})`;
      },
      onTouchEnd: () => finishZoom(),
      onTouchCancel: () => finishZoom(true),
    },
  };
}
