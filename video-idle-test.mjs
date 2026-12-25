import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const b = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await b.newPage();
  await p.goto(process.env.STUDIO_URL || "http://127.0.0.1:5197");
  await p
    .locator("input[type=file]")
    .first()
    .evaluate(
      (e) =>
        (e.onchange = (e) => {
          e.stopPropagation();
          window.clip = e.target.files[0];
        }),
    );
  await p.locator("input[type=file]").first().setInputFiles(process.argv[2]);
  const result = await p.evaluate(async () => {
    const { pipeline } = await import("/videoGrade.ts"),
      { idleVideo } = await import("/idleVideo.ts");
    const c = document.createElement("canvas"),
      pipe = pipeline(c, 1280, 720),
      g = { global: { contrast: 24 }, upstream: [{ global: { temp: 30 } }] };
    const glProto = WebGL2RenderingContext.prototype,
      draw = glProto.drawArrays;
    let calls = 0;
    glProto.drawArrays = function (...args) {
      calls++;
      return draw.apply(this, args);
    };
    pipe.context.fillStyle = "red";
    pipe.context.fillRect(0, 0, 1280, 720);
    pipe.render(g, 0, true, undefined, 1280);
    const initial = c.toDataURL(),
      warm = document.createElement("canvas");
    warm.width = 640;
    warm.height = 360;
    warm.getContext("2d").fillStyle = "blue";
    warm.getContext("2d").fillRect(0, 0, 640, 360);
    pipe.warmFrame(g, warm, 1);
    const invisible = initial === c.toDataURL();
    calls = 0;
    pipe.render(g, 1, true, warm, 640, false, true);
    const hit = calls === 0;
    const cached = c.toDataURL();
    pipe.render(g, 1, true, warm, 640);
    const same = cached === c.toDataURL() && cached !== initial;
    const frames = [];
    const idle = idleVideo(window.clip);
    idle.queue(
      0,
      30,
      640,
      360,
      () => true,
      (image, time) => {
        pipe.warmFrame(g, image, time);
        frames.push(time);
      },
    );
    await new Promise((r) => setTimeout(r, 2200));
    idle.cancel();
    calls = 0;
    for (const t of frames) pipe.render(g, t, true, warm, 640, false, true);
    const cost = calls;
    pipe.dispose();
    return { invisible, hit, same, frames, cost };
  });
  console.log(result);
  assert.ok(result.invisible && result.hit && result.same && result.cost === 0);
  if (!process.env.WK) assert.ok(result.frames.length >= 2);
} finally {
  await b.close();
}
