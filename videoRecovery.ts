// Serialize writes and retain only the newest pending edit while IndexedDB is busy.
export function recoveryQueue<T extends object>(
  initial: T,
  write: (data: T) => Promise<void>,
  warn: () => void,
) {
  let saved = initial,
    latest = initial,
    dirtySince = 0,
    timer: ReturnType<typeof setTimeout>,
    running: Promise<void> | undefined,
    retries = 0,
    closed = false;
  function schedule(delay: number) {
    clearTimeout(timer);
    if (!closed) timer = setTimeout(flush, delay);
  }
  function change(value: T) {
    if (closed || value === latest) return;
    latest = value;
    if (!dirtySince) dirtySince = Date.now();
    retries = 0;
    schedule(Math.min(500, Math.max(0, dirtySince + 2000 - Date.now())));
  }
  function flush() {
    clearTimeout(timer);
    if (closed || running) return running;
    if (latest === saved) {
      dirtySince = 0;
      return;
    }
    const value = latest;
    dirtySince = 0;
    running = write(value)
      .then(
        () => {
          saved = value;
          retries = 0;
        },
        () => {
          retries++;
          if (retries === 1) warn();
        },
      )
      .finally(() => {
        running = undefined;
        if (closed || latest === saved) return;
        if (latest !== value) void flush();
        else if (retries <= 3) schedule(1000 * 2 ** (retries - 1));
      });
    return running;
  }
  return {
    change,
    flush,
    async settle(value: T) {
      change(value);
      await flush();
      while (running) await running;
      clearTimeout(timer);
    },
    dispose() {
      closed = true;
      clearTimeout(timer);
    },
  };
}
