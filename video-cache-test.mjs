import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.env.WK ? webkit : chromium).launch(
  process.env.WK
    ? {}
    : { channel: "chrome", args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await browser.newPage();
  await p.goto(process.env.STUDIO_URL || "http://127.0.0.1:5197");
  const result = await p.evaluate(async () => {
    const { pipeline } = await import("/videoGrade.ts");
    const canvas = document.createElement("canvas");
    const pipe = pipeline(canvas, 1280, 720);
    pipe.preparePreview();
    const ctx = pipe.context;
    const fill = ctx.createLinearGradient(0, 0, 1280, 720);
    fill.addColorStop(0, "orange");
    fill.addColorStop(1, "purple");
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 1280, 720);
    const proto = WebGL2RenderingContext.prototype,
      draw = proto.drawArrays;
    let calls = 0;
    proto.drawArrays = function (...args) {
      calls++;
      return draw.apply(this, args);
    };
    const upstream = [
      { global: { temp: 20 } },
      { global: { sat: 15 } },
      { global: { contrast: 10 } },
    ];
    const recipe = (i) => ({
      upstream,
      global: { exposure: i / 20 },
      downstream: [{ global: { vib: 10 } }],
    });
    pipe.render(recipe(0), 0, true, undefined, 1280);
    canvas.toDataURL();
    calls = 0;
    const start = performance.now();
    for (let i = 1; i <= 12; i++)
      pipe.render(recipe(i), 0, false, undefined, 1280);
    const url = canvas.toDataURL(),
      ms = performance.now() - start,
      passes = calls;
    pipe.render(recipe(12), 0, true, undefined, 1280);
    const same = url === canvas.toDataURL();
    const middle = (i) => ({
      upstream: upstream.slice(0, 2),
      global: { exposure: i / 20 },
      downstream: [{ global: { vib: 10 } }, { global: { sat: -22 } }],
    });
    pipe.render(middle(0), 0, true, undefined, 1280);
    calls = 0;
    for (let i = 1; i <= 12; i++)
      pipe.render(middle(i), 0, false, undefined, 1280);
    const early = calls,
      snapshot = canvas.toDataURL();
    pipe.render(middle(12), 0, true, undefined, 1280);
    const middleSame = snapshot === canvas.toDataURL();
    // Changing stack length must never reuse a final (flipped) framebuffer.
    let transitions = true;
    for (const target of [4, 5, 3, 2, 1, 5, 4]) {
      const grade = {
        global: { temp: 20 },
        downstream: [
          { global: { sat: 15 } },
          { global: { contrast: 10 } },
          { global: { vib: 11 } },
          { global: { exposure: 0.2 } },
        ].slice(0, target - 1),
      };
      pipe.render(grade, 0, false, undefined, 1280);
      const reused = canvas.toDataURL();
      pipe.render(grade, 0, true, undefined, 1280);
      transitions &&= reused === canvas.toDataURL();
    }
    // HSL on the first CineDesk node blocks fusion. Switching from the
    // slider budget to the paused budget must resize its intermediate texture.
    const hsl = (lift) => ({
      global: { cineLift: 0.2, proPicked: 1, proHue: 30, proSat: 80, proLight: 50, proLift: lift },
      downstream: [{ global: { cineSkin: 65 } }, { global: { cineAmber: 80 } }],
    });
    pipe.render(hsl(30), 0, true, undefined, 480);
    pipe.render(hsl(34), 0, false, undefined, 960);
    const settled = canvas.toDataURL();
    const reference = document.createElement("canvas");
    const fresh = pipeline(reference, 1280, 720);
    fresh.context.drawImage(ctx.canvas, 0, 0);
    fresh.render(hsl(34), 0, true, undefined, 960);
    const matchedHsl = settled === reference.toDataURL();
    fresh.dispose();
    const g = recipe(3);
    const seek = (t) => pipe.render(g, t, true, undefined, 1280, true);
    seek(1);
    const first = canvas.toDataURL();
    ctx.fillStyle = "blue";
    ctx.fillRect(0, 0, 1280, 720);
    seek(2);
    const different = first !== canvas.toDataURL();
    calls = 0;
    seek(1);
    const restored = first === canvas.toDataURL() && calls === 0;
    pipe.render(recipe(9), 1, true, undefined, 1280, true);
    const invalidated = first !== canvas.toDataURL();
    const small = recipe(9);
    pipe.render(small, 3, true, undefined, 640, true);
    calls = 0;
    pipe.render(small, 3, true, undefined, 1280, true);
    const resized = calls > 0;
    const high = canvas.toDataURL();
    calls = 0;
    pipe.render(
      { ...small, volume: 7, name: "Test" },
      3,
      false,
      undefined,
      1280,
    );
    const unchanged = calls === 0 && high === canvas.toDataURL();
    pipe.releasePreviewCache();
    calls = 0;
    pipe.render(small, 3, true, undefined, 1280, true);
    const released = calls > 0 && high === canvas.toDataURL();
    const plain = canvas.toDataURL();
    const dormant = {
      ...small,
      upstream: [
        ...upstream,
        {
          global: { matchStrength: 0, anchor0: 0.4, cm0: 0.2, nodeOpacity: 64 },
        },
      ],
    };
    calls = 0;
    pipe.render(dormant, 3, true, undefined, 1280);
    // Exposure and vibrance share one pass. The dormant node adds none.
    const skipped = calls === 4 && canvas.toDataURL() === plain;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 1280, 720);
    const replay = { upstream, global: { exposure: 0.6 } };
    const play = t => pipe.render(replay, t, true, undefined, 1280, false, true);
    play(0);
    const original = canvas.toDataURL();
    for (let i = 1; i < 10; i++) play(i / 24);
    calls = 0;
    play(0);
    const replayHit = calls === 0 && canvas.toDataURL() === original;
    play(1);
    calls = 0;
    pipe.render({ ...replay, global: { exposure: 1 } }, 1, false, undefined, 1280);
    const finalOnly = calls === 1 && canvas.toDataURL() !== original;
    pipe.dispose();
    return {
      replayHit, finalOnly, matchedHsl,
      transitions,
      unchanged,
      resized,
      released,
      skipped,
      passes,
      early,
      middleSame,
      ms,
      same,
      different,
      restored,
      invalidated,
    };
  });
  console.log(result);
  assert(result.replayHit && result.finalOnly);
  assert(
    result.same && result.different && result.restored && result.invalidated,
  );
  assert(
    result.unchanged && result.resized && result.released && result.skipped,
  );
  assert(
    result.matchedHsl && result.transitions &&
      result.passes <= 24 &&
      result.early <= 36 &&
      result.middleSame,
  );
} finally {
  await browser.close();
}
