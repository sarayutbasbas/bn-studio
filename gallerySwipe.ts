import { useLayoutEffect, useRef } from "react";

export function useGallerySwipe(
  page,
  visible,
  selected: string[],
  pick,
  setSelecting,
  block,
  limit = Infinity,
  swipe?: (direction: number) => void,
) {
  const navigate = useRef(swipe);
  navigate.current = swipe;
  const latest = useRef(selected);
  latest.current = selected;
  useLayoutEffect(() => {
    if (!visible) return;
    const root: HTMLElement = page.current;
    const header = root.querySelector(".galleryHead")!;
    let tiles: HTMLElement[] = [],
      start = -1,
      end = -1,
      x = 0,
      y = 0,
      ox = 0,
      oy = 0;
    let active = false,
      frame = 0,
      timer = 0,
      before: Set<string>,
      adding = false;
    function select(index: number) {
      if (index < 0 || index === end) return;
      end = index;
      const next = new Set(before);
      for (let i = start; ; i += start < end ? 1 : -1) {
        const id = tiles[i].dataset.tile!;
        if (!adding) next.delete(id);
        else if (next.size < limit) next.add(id);
        if (i === end) break;
      }
      pick([...next]);
    }
    function track() {
      const top =
        (header?.getBoundingClientRect().bottom ??
          root.getBoundingClientRect().top) + 1;
      const bottom = root.getBoundingClientRect().bottom - 2;
      const cy = Math.max(top, Math.min(bottom, y));
      const cx = Math.max(1, Math.min(root.clientWidth - 2, x));
      // Look through the floating trash button and bridge the gutters.
      for (const [dx, dy] of [
        [0, 0],
        [2, 2],
        [-2, -2],
        [2, -2],
        [-2, 2],
      ]) {
        const tile = document
          .elementsFromPoint(cx + dx, cy + dy)
          .find((e) => e.hasAttribute("data-tile"));
        if (tile) {
          select(tiles.indexOf(tile as HTMLElement));
          return;
        }
      }
      if (cy >= tiles[tiles.length - 1].getBoundingClientRect().bottom)
        select(tiles.length - 1);
    }
    let last = 0;
    function tick(now: number) {
      const edge = 60,
        top =
          header?.getBoundingClientRect().bottom ??
          root.getBoundingClientRect().top;
      const speed = Math.min(
        1,
        Math.max(
          -1,
          (Math.max(0, y - root.getBoundingClientRect().bottom + edge) -
            Math.max(0, top + edge - y)) /
            edge,
        ),
      );
      const old = root.scrollTop;
      if (speed) root.scrollTop += speed * Math.min(32, now - last) * 0.85;
      last = now;
      if (root.scrollTop !== old) track();
      frame = requestAnimationFrame(tick);
    }
    function activate() {
      clearTimeout(timer);
      active = true;
      setSelecting(true);
      select(start);
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
    let sliding = false,
      canSlide = false;
    function finish(event?: Event) {
      if (sliding && event?.type === "touchend") {
        const point = (event as TouchEvent).changedTouches[0];
        const dx = point.clientX - ox;
        if (
          Math.abs(dx) > 48 &&
          Math.abs(dx) > 1.4 * Math.abs(point.clientY - oy)
        ) {
          block.current = performance.now() + 300;
          navigate.current?.(Math.sign(dx));
        }
      }
      canSlide = sliding = false;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      if (active) block.current = performance.now() + 250;
      active = false;
      start = end = -1;
      tiles = [];
    }
    function startAt(
      e: TouchEvent | PointerEvent,
      point: Touch | PointerEvent,
    ) {
      const tile = (e.target as Element).closest<HTMLElement>("[data-tile]");
      canSlide =
        !!navigate.current &&
        "touches" in e &&
        !(e.target as Element).closest(
          ".galleryMenu,.galleryUtilities,.galleryToolbar",
        );
      if (canSlide) {
        ox = point.clientX;
        oy = point.clientY;
      }
      if (!tile) return;
      tiles = Array.from(root.querySelectorAll<HTMLElement>("[data-tile]"));
      start = tiles.indexOf(tile);
      before = new Set(latest.current);
      adding = !before.has(tile.dataset.tile!);
      ox = x = point.clientX;
      oy = y = point.clientY;
      timer = window.setTimeout(activate, 350);
    }
    function begin(e: TouchEvent) {
      finish();
      if (e.touches.length === 1) startAt(e, e.touches[0]);
    }
    function mouseStart(e: PointerEvent) {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      finish();
      startAt(e, e);
    }
    function mouseEnd(e: PointerEvent) {
      if (e.pointerType === "mouse") finish();
    }
    function move(e: TouchEvent | PointerEvent) {
      if (canSlide && !active && "touches" in e && e.touches.length === 1) {
        const dx = Math.abs(e.touches[0].clientX - ox),
          dy = Math.abs(e.touches[0].clientY - oy);
        if (Math.max(dx, dy) < 6) return;
        if (!sliding && dy >= dx) return finish();
        clearTimeout(timer);
        sliding = true;
        if (e.cancelable) e.preventDefault();
        return;
      }
      if (start < 0) return;
      if ("touches" in e ? e.touches.length !== 1 : e.pointerType !== "mouse")
        return;
      const point = "touches" in e ? e.touches[0] : e;
      x = point.clientX;
      y = point.clientY;
      if (!active) {
        const dx = Math.abs(x - ox),
          dy = Math.abs(y - oy);
        if (Math.max(dx, dy) < 6) return;
        if (dy > dx) return finish();
        activate();
      }
      if (e.cancelable) e.preventDefault();
      track();
    }
    root.addEventListener("pointerdown", mouseStart);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", mouseEnd);
    window.addEventListener("pointercancel", mouseEnd);
    root.addEventListener("touchstart", begin, { passive: true });
    root.addEventListener("touchmove", move, { passive: false });
    root.addEventListener("touchend", finish);
    root.addEventListener("touchcancel", finish);
    window.addEventListener("blur", finish);
    return () => {
      finish();
      root.removeEventListener("pointerdown", mouseStart);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", mouseEnd);
      window.removeEventListener("pointercancel", mouseEnd);
      root.removeEventListener("touchstart", begin);
      root.removeEventListener("touchmove", move);
      root.removeEventListener("touchend", finish);
      root.removeEventListener("touchcancel", finish);
      window.removeEventListener("blur", finish);
    };
  }, [visible, page, pick, setSelecting, block, limit]);
}
