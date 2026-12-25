import { webkit, chromium } from "playwright";
for (const type of [chromium, webkit]) {
  const browser = await type.launch(
    type === chromium ? { channel: "chrome" } : {},
  );
  try {
    const p = await browser.newPage();
    await p.goto(process.env.STUDIO_URL || "http://127.0.0.1:5197");
    console.log(
      type.name(),
      await p.evaluate(async () => {
        const { matchGrade, matchFit, matchCube } =
          await import("/colorMatch.ts");
        const { expandMatch, renderNodes } = await import("/gradeStack.ts");
        const imgs = await Promise.all(
          ["Alps", "Desert"].map(async (name) => {
            const img = new Image();
            img.src = "/" + name + ".jpg";
            await img.decode();
            return img;
          }),
        );
        const global = matchGrade(...imgs, []);
        const grade = expandMatch({ global }, 0);
        const median = (values) =>
          values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
        const times = [],
          plans = [],
          hash = [];
        for (let i = 0; i < 15; i++) {
          const fit = matchFit(global);
          fit[18] *= (i + 1) / 15;
          let start = performance.now();
          const bytes = matchCube(fit);
          times.push(performance.now() - start);
          hash.push(
            bytes.reduce((a, v) => Math.imul(a ^ v, 16777619), 2166136261),
          );
          start = performance.now();
          for (let j = 0; j < 500; j++)
            if (renderNodes(grade).length !== 1) throw Error("fusion");
          plans.push(performance.now() - start);
        }
        return { cubeMs: median(times), plans500Ms: median(plans), hash };
      }),
    );
  } finally {
    await browser.close();
  }
}
