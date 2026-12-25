// Resolution control only. Never adjust the media clock, motion path or FPS.
export function previewQuality() {
  const levels = [1, 0.875, 0.75, 0.625, 0.5];
  let level,
    previous,
    windowStart,
    frames,
    late,
    healthySince,
    overload,
    recoveryDelay;
  function restart(now) {
    windowStart = now;
    frames = late = overload = 0;
  }
  function resume() {
    // Time spent paused or buffering is not a missed presentation deadline.
    previous = healthySince = null;
    restart(0);
  }
  function reset() {
    recoveryDelay = 1100;
    level = 0;
    resume();
  }
  reset();
  return {
    reset,
    resume,
    // Wall times are milliseconds. Sample timestamps and durations are seconds.
    observe(now, cost, pts, duration, rate, hd = false, skipped = 0) {
      const last = previous;
      // Strength changes may redraw a paused or repeated picture many times.
      if (last && pts === last.pts) return levels[level];
      previous = { now, pts, duration, rate };
      if (
        !last ||
        pts < last.pts ||
        rate !== last.rate ||
        now - last.now > Math.max(600, (4000 * last.duration) / rate)
      ) {
        restart(now);
        healthySince = null;
        return levels[level];
      }

      // Judge delivery against the previous sample's actual display interval.
      // A long VFR picture is not a dropped frame. A jump in PTS can reveal
      // missed frames even when the GPU submits its draw calls very quickly.
      const budget = (last.duration * 1000) / rate;
      // A busy GPU can still deliver on time. Allow for clock rounding.
      const missed = pts - last.pts > last.duration * 1.55 + 0.001;
      if (
        skipped > 0 ||
        missed ||
        now - last.now > budget * 1.65 ||
        cost > budget * 1.05
      )
        late++;
      frames++;
      // React to sustained stalls before the normal sampling window ends.
      overload =
        skipped >= 2 || cost > budget * 1.6 || now - last.now > budget * 2.4
          ? overload + 1
          : 0;
      if (overload >= 3) {
        level = Math.min(hd ? 2 : levels.length - 1, level + 1);
        healthySince = null;
        restart(now);
      }
      if (now - windowStart >= 300 && frames >= 4) {
        const pressure = late / frames;
        if (late >= 2 && pressure >= 0.2) {
          if (healthySince !== null && now - healthySince < 900)
            recoveryDelay = Math.min(4400, recoveryDelay * 2);
          level = Math.min(
            hd ? 2 : levels.length - 1,
            level + (pressure >= 0.5 ? 2 : 1),
          );
          healthySince = null;
        } else if (pressure <= 0.05) {
          healthySince ??= windowStart;
          if (level && now - healthySince >= recoveryDelay) {
            level--;
            if (!level) recoveryDelay = 1100;
            healthySince = now;
          }
        } else {
          healthySince = null;
        }
        restart(now);
      }
      return levels[level];
    },
  };
}
