import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const b = await engine.launch(
    engine === chromium
      ? { channel: "chrome", args: ["--enable-unsafe-swiftshader"] }
      : {},
  );
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    p.setDefaultTimeout(6000);
    p.on("pageerror", console.error);
    await p.goto("http://localhost:9001");
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles("public/Dolomites.jpg");
    const tap = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    await p.locator("main[data-editing]").waitFor();
    await tap("คลังภาพ");
    await p.locator(".photoBytes").first().waitFor();
    const gallery = p.locator(".galleryPage");
    assert.equal(await gallery.getAttribute("data-columns"), "6");
    for (const count of [4, 3, 2, 2]) {
      await gallery.evaluate((el) => {
        for (const [name, x] of [
          ["touchstart", 150],
          ["touchmove", 230],
          ["touchend", 0],
        ]) {
          const event = new Event(name, { bubbles: true });
          Object.defineProperty(event, "touches", {
            value: x
              ? [
                  { clientX: 50, clientY: 150 },
                  { clientX: x, clientY: 150 },
                ]
              : [],
          });
          el.dispatchEvent(event);
        }
      });
      await p.waitForTimeout(100);
      assert.equal(await gallery.getAttribute("data-columns"), String(count));
    }
    await p.reload();
    assert.equal(await gallery.getAttribute("data-columns"), "2");
    await p.locator("[data-tile]").first().tap();
    await p.locator("main[data-editing]").waitFor();
    const read = () =>
      p.evaluate(async () => {
        const db = await new Promise((resolve) => {
          const req = indexedDB.open("StudioBN");
          req.onsuccess = () => resolve(req.result);
        });
        const get = (store) =>
          new Promise((resolve) => {
            const q = db.transaction(store).objectStore(store).getAll();
            q.onsuccess = () => resolve(q.result[0]);
          });
        const file = await get("files"),
          photo = await get("photos"),
          edit = await get("edits");
        db.close();
        return [
          file.bytes instanceof ArrayBuffer,
          photo.thumb instanceof ArrayBuffer,
          edit?.a.ratio,
          edit?.past.length,
        ];
      });
    await p.waitForTimeout(500);
    const original = await read();
    assert.deepEqual(original.slice(0, 2), [true, true]);
    for (const confirm of [false, true]) {
      await tap("ครอป");
      await tap("อัตราส่วน");
      await tap("16 × 9");
      await p.waitForTimeout(500);
      assert.deepEqual(await read(), original);
      if (!confirm && engine === chromium) {
        // Simulate an import from the previous Blob-backed library.
        await p.evaluate(
          () =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open("StudioBN");
              request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction("photos", "readwrite");
                const store = tx.objectStore("photos");
                const rows = store.getAll();
                rows.onsuccess = () => {
                  const row = rows.result[0];
                  store.put({
                    ...row,
                    thumb: new Blob([row.thumb], { type: "image/jpeg" }),
                  });
                };
                tx.oncomplete = () => {
                  db.close();
                  resolve();
                };
                tx.onabort = () => reject(tx.error);
              };
            }),
        );
        assert.equal((await read())[1], false);
      }
      await tap(confirm ? "ใช้การครอป" : "ยกเลิกการครอป");
      await tap("คลังภาพ");
      await p.waitForTimeout(550);
      if (!confirm) {
        assert.deepEqual(await read(), original);
        await p.reload();
        await p.locator("[data-tile]").first().tap();
      } else assert.ok((await read())[2] > 0);
    }
    console.log(engine.name(), "storage and crop OK");
  } finally {
    await b.close();
  }
}
