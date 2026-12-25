// Intervals are half-open and always use the original clip's time base.
export function selectRanges(ranges, left, right, remove) {
  return ranges.flatMap(({from, to}) => remove
    ? [{from, to: Math.min(left, to)}, {from: Math.max(from, right), to}]
    : [{from: Math.max(from, left), to: Math.min(to, right)}])
    .filter(r => r.to - r.from > 1e-6);
}

export function retainedTime(ranges, t, step, backward = false) {
  let previous;
  for (const range of ranges) {
    if (t < range.from) {
      if (!previous || !backward) return range.from;
      break;
    }
    if (t < range.to) return t;
    previous = range;
  }
  return Math.max(previous.from, previous.to - step);
}

