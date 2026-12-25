import { flushSync } from "react-dom";

// Keep the outgoing sheet mounted until its last frame, then swap in one paint.
export function dismissSheet(selector: string, done: () => void) {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return done();
  if (el.dataset.closing) return;
  el.dataset.closing = "true";
  const backdrop = el.closest(".back");
  const fade = backdrop?.animate(
    [{ opacity: getComputedStyle(backdrop).opacity }, { opacity: 0 }],
    { duration: 180, fill: "forwards" },
  );
  const motion = el.animate(
    [
      {
        transform: getComputedStyle(el).transform,
        opacity: getComputedStyle(el).opacity,
      },
      { transform: "translateY(32px)", opacity: 0 },
    ],
    { duration: 180, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" },
  );
  motion.onfinish = () => {
    delete el.dataset.closing;
    flushSync(done);
    motion.cancel();
    fade?.cancel();
  };
}

// A popup may be nested inside a scrolling panel (e.g. crop ratios).
// Keep only its branch interactive, including during the exit animation.
export function watchPopups(main: HTMLElement) {
  const blocked = new Set<HTMLElement>();
  function release() {
    for (const node of blocked) node.inert = false;
    blocked.clear();
  }
  let current: Element | null = null;
  function update() {
    const popup =
      main.querySelector(".busy") || main.querySelector(".back,.moreBackdrop");
    if (current === popup) return;
    current = popup;
    release();
    for (let node = popup; node && node !== main; node = node.parentElement) {
      for (const sibling of node.parentElement!.children) {
        if (
          sibling instanceof HTMLElement &&
          sibling !== node &&
          !sibling.inert &&
          !sibling.matches(".recoverApp,.toast,input[type=file]")
        ) {
          sibling.inert = true;
          blocked.add(sibling);
        }
      }
    }
  }
  const observer = new MutationObserver(update);
  observer.observe(main, { childList: true, subtree: true });
  update();
  return () => {
    observer.disconnect();
    release();
  };
}

// Transform only the preview layer, leaving the navigation and layout fixed.
export function pullPreviewLayer(el: HTMLElement, gallery: boolean, commit: () => void) {
  const height = el.getBoundingClientRect().height;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Once the preview reaches half size, only its vertical position changes.
  const threshold = gallery ? Math.min(96, height * .175) : 48;
  const travel = gallery ? height * .75 + 1 : height;
  const frame = (y:number) => gallery ? {
    transformOrigin: "center center",
    transform: `translateY(${y}px) scale(${1-.5*Math.min(1,y/threshold)})`,
  } : {
    translate: `0 ${y}px`,
    clipPath: `inset(0 0 ${y}px 0)`,
  };
  const original = gallery
    ? {transformOrigin:el.style.transformOrigin,transform:el.style.transform}
    : {translate:el.style.translate,clipPath:el.style.clipPath};
  function cancel(){ Object.assign(el.style,original); }
  let distance=0, peak=0;
  function move(dy:number) {
    distance=Math.max(0,dy);
    peak=Math.max(peak,distance);
    Object.assign(el.style,frame(Math.min(travel,distance)));
  }
  function finish(released:boolean,tapped=false) {
    const close=tapped || (released && distance>=threshold && peak-distance<16);
    const from=Math.min(travel,distance);
    const to=close?travel:0;
    cancel();
    if (reduced || Math.abs(to-from)<1) {
      if(close) commit();
      return;
    }
    el.dataset.closing="true";
    const motion=el.animate([frame(from),frame(to)],{
      duration:close?210:180,
      easing:gallery && close ? "cubic-bezier(.35,.12,.65,1)" : "cubic-bezier(.22,.75,.25,1)",
      fill:"forwards"
    });
    motion.onfinish=()=>{
      delete el.dataset.closing;
      if(close && el.isConnected)flushSync(commit);
      motion.cancel();
    };
  }
  return {move,finish,cancel};
}
