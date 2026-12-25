// Keep the outgoing frame visible until WebGL has painted the next photo.
export function slidePhoto(canvas: HTMLCanvasElement, direction: number) {
  if (!direction || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;
  const parent = canvas.parentElement!,
    rect = canvas.getBoundingClientRect(),
    view = parent.getBoundingClientRect();
  const cover = document.createElement("div"),
    copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  const ctx = copy.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(canvas, 0, 0);
  cover.className = "slideCover";
  Object.assign(copy.style, {
    position: "absolute",
    left: rect.left - view.left + "px",
    top: rect.top - view.top + "px",
    width: rect.width + "px",
    height: rect.height + "px",
  });
  cover.appendChild(copy);
  parent.appendChild(cover);
  let animation: Animation | undefined;
  function cancel() {
    animation?.cancel();
    cover.remove();
    copy.width = 0;
  }
  return {
    cancel,
    play() {
      const distance = direction * parent.clientWidth;
      const timing = { duration: 280, easing: "cubic-bezier(.22,.72,.18,1)" };
      const shift = (n: number) => ({
        transform: "translate3d(" + n + "px,0,0)",
      });
      animation = canvas.animate([shift(distance), shift(0)], timing);
      const out = cover.animate([shift(0), shift(-distance)], {
        ...timing,
        fill: "forwards",
      });
      out.onfinish = out.oncancel = cancel;
    },
  };
}

// Move the live canvas during the gesture. Keep a thumbnail in front until
// the replacement WebGL frame is ready, even if decoding takes longer.
export function dragPhoto(
  canvas: HTMLCanvasElement,
  adjacent: (i: number) => string,
  companions: HTMLElement[] = [],
) {
  const layers = [canvas, ...companions];
  const root = canvas.parentElement!;
  const width = root.clientWidth;
  const img = new Image();
  img.className = "swipeNeighbor";
  root.append(img);
  let direction = 0,
    dx = 0;
  const shift = (n: number) => "translate3d(" + n + "px,0,0)";
  const reset = () => {
    for (const layer of layers) layer.style.transform = "";
    img.remove();
  };
  function move(x: number) {
    dx = Math.max(-width, Math.min(width, x));
    const next = dx < 0 ? 1 : -1;
    if (direction !== next) {
      direction = next;
      const src = adjacent(next);
      img.hidden = !src;
      if (src) img.src = src;
      else img.removeAttribute("src");
    }
    for (const layer of layers) layer.style.transform = shift(img.hidden ? dx * 0.12 : dx);
    img.style.transform = shift(dx + direction * width);
  }
  function finish(accept: boolean) {
    if (img.hidden) {
      reset();
      return { cancel: reset, ready: Promise.resolve(), play: reset };
    }
    const timing = {
      duration: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 210,
      easing: "cubic-bezier(.2,.7,.25,1)",
      fill: "forwards" as const,
    };
    const destination = accept ? -direction * width : 0;
    const track = (el: HTMLElement, d: number) =>
      el.animate(
        [{ transform: shift(dx + d) }, { transform: shift(destination + d) }],
        timing,
      );
    const outgoing = layers.map(layer => track(layer, 0));
    const out = outgoing[0];
    const incoming = track(img, direction * width);
    const cancel = () => {
      outgoing.forEach(animation => animation.cancel());
      incoming.cancel();
      reset();
    };
    if (!accept) out.onfinish = cancel;
    else img.classList.add("slideCover");
    return {
      cancel,
      cover: img,
      ready: out.finished.catch(() => {}),
      play() {
        out.finished.then(
          () => {
            outgoing.forEach(animation => animation.cancel());
            for (const layer of layers) layer.style.transform = "";
            const fade = img.animate([{ opacity: 1 }, { opacity: 0 }], {
              duration: 100,
            });
            fade.onfinish = () => img.remove();
          },
          () => img.remove(),
        );
      },
    };
  }
  return { move, finish, reset };
}
