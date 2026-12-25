import assert from "node:assert/strict";
import test from "node:test";
import { recoveryQueue } from "./videoRecovery.ts";
import { previewCache } from "./previewCache.ts";

const drain = () => new Promise((r) => setImmediate(r));
test("continuous changes checkpoint within two seconds, coalesce during writes and retry failures", async (t) => {
  const clock = t.mock.timers;
  clock.enable({ apis: ["setTimeout", "Date"], now: 1000 });
  let unblock,
    warnings = 0;
  const writes = [];
  const queue = recoveryQueue(
    {},
    async (v) => {
      writes.push(v.n);
      if (writes.length === 1) await new Promise((r) => (unblock = r));
      if (writes.length === 2) throw Error("busy");
    },
    () => warnings++,
  );
  for (let n = 1; n <= 20; n++) {
    queue.change({ n });
    clock.tick(100);
  }
  assert.deepEqual(writes, [20]);
  queue.change({ n: 21 });
  queue.change({ n: 22 });
  clock.tick(500);
  assert.deepEqual(writes, [20]);
  unblock();
  await drain();
  assert.equal(warnings, 1);
  clock.tick(1000);
  await drain();
  assert.deepEqual(writes, [20, 22, 22]);
  await queue.settle({ n: 23 });
  assert.equal(writes.at(-1), 23);
  queue.dispose();
});
test("expire only unused previews and invalidate pending reads", async (t) => {
  const clock = t.mock.timers;
  clock.enable({ apis: ["setTimeout"] });
  globalThis.window = globalThis;
  globalThis.document = { hidden: false };
  let closed = 0;
  const cache = previewCache(
    () => ({
      terminate() {},
      postMessage() {
        queueMicrotask(() =>
          this.onmessage({
            data: {
              proxy: {
                width: 10,
                height: 10,
                close() {
                  closed++;
                },
              },
            },
          }),
        );
      },
    }),
    async () => ({}),
  );
  const warm = () =>
    cache.warm(
      ["a", "b"].map((id) => ({ id, width: 10, height: 10 })),
      new AbortController().signal,
    );
  await warm();
  const taken = cache.take("a");
  assert.equal(cache.memory(), 400);
  clock.tick(60000);
  assert.equal(cache.memory(), 0);
  assert.equal(closed, 1);
  taken.proxy.close();
  const pending = warm();
  cache.clear();
  await pending;
  assert.equal(cache.memory(), 0);
  assert.equal(closed, 2);
});
