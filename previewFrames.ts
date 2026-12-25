import { videoMemory } from "./videoMemory";
// Small, GPU-only LRU for revisiting graded frames while scrubbing.
// Each pipeline owns its framebuffer. Never read pixels back to JavaScript.
export function previewFrames(gl: WebGL2RenderingContext) {
  const entries = new Map<number, WebGLTexture>();
  let fb: WebGLFramebuffer,
    recipe: object,
    limit = 0,
    w = 0,
    h = 0;
  const F = gl.FRAMEBUFFER,
    T = gl.TEXTURE_2D;
  function clear() {
    for (const texture of entries.values()) gl.deleteTexture(texture);
    entries.clear();
    recipe = undefined;
    if (fb) gl.deleteFramebuffer(fb);
    fb = undefined;
  }
  function copy(texture: WebGLTexture, restore: boolean) {
    const target = restore ? gl.READ_FRAMEBUFFER : gl.DRAW_FRAMEBUFFER;
    gl.bindFramebuffer(target, fb);
    gl.framebufferTexture2D(target, gl.COLOR_ATTACHMENT0, T, texture, 0);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(F, null);
  }
  function restore(key: object, time: number, edge = 0, playback = false) {
    if (
      edge !== limit ||
      key !== recipe ||
      (!playback &&
        (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h))
    )
      return false;
    if (playback)
      for (const t of entries.keys())
        if (Math.abs(t - time) < 0.00001) {
          time = t;
          break;
        }
    const texture = entries.get(time);
    if (!texture) return false;
    if (playback) {
      if (gl.canvas.width !== w) gl.canvas.width = w;
      if (gl.canvas.height !== h) gl.canvas.height = h;
    }
    entries.delete(time);
    entries.set(time, texture);
    copy(texture, true);
    return true;
  }
  function save(
    key: object,
    time: number,
    edge = 0,
    width = gl.drawingBufferWidth,
    height = gl.drawingBufferHeight,
    paint?: (fb: WebGLFramebuffer) => void,
    playback = false,
  ) {
    if (edge !== limit || key !== recipe || width !== w || height !== h)
      clear();
    limit = edge;
    w = width;
    h = height;
    recipe = key;
    // Reserve room for the renderer's intermediate textures on low-memory devices.
    const max = Math.min(8, Math.floor(videoMemory.frameBytes / (w * h * 4)));
    if (!max || !w || !h || entries.has(time)) return;
    // Pin the start of a run. Sequential playback must not evict every
    // frame just before a loop, or keep copying after the budget fills.
    if (playback && entries.size >= max) return;
    fb ??= gl.createFramebuffer();
    if (!fb) return;
    let texture: WebGLTexture;
    if (entries.size >= max) {
      const oldest = entries.keys().next().value;
      texture = entries.get(oldest);
      entries.delete(oldest);
    } else {
      texture = gl.createTexture();
      if (!texture) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(T, texture);
      gl.texStorage2D(T, 1, gl.RGBA8, w, h);
      gl.bindTexture(T, null);
      gl.bindFramebuffer(F, fb);
      gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, T, texture, 0);
      const complete = gl.checkFramebufferStatus(F) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(F, null);
      if (!complete) {
        gl.deleteTexture(texture);
        clear();
        return;
      }
    }
    if (paint) {
      gl.bindFramebuffer(F, fb);
      gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, T, texture, 0);
      try {
        paint(fb);
      } catch (error) {
        gl.deleteTexture(texture);
        clear();
        throw error;
      } finally {
        gl.bindFramebuffer(F, null);
      }
    } else copy(texture, false);
    entries.set(time, texture);
  }
  return { save, restore, clear };
}
