// Symmetric temporal filter in seconds. Reflect around the endpoints of each
// shot so constant-speed pans keep their velocity even at the first/last frame.
export function smoothPath(rows, aspect, path) {
  path.length = 0;
  const sigma = 0.125,
    window = 3 * sigma + 1e-9;
  for (let start = 0, end; start < rows.length; start = end) {
    end = start + 1;
    while (
      end < rows.length &&
      rows[end][5] === rows[start][5] &&
      rows[end][0] - rows[end - 1][0] < 0.25
    )
      end++;
    const first = rows[start],
      last = rows[end - 1];
    for (let i = start; i < end; i++) {
      const [time, x, y, r, , cut] = rows[i];
      let sx = 0,
        sy = 0,
        sr = 0,
        sum = 0;
      function add(t, u, v, a) {
        const w = Math.exp(-0.5 * ((t - time) / sigma) ** 2);
        sx += w * (u - x);
        sy += w * (v - y);
        sr += w * (a - r);
        sum += w;
      }
      for (let j = i; j >= start && time - rows[j][0] <= window; j--)
        add(rows[j][0], rows[j][1], rows[j][2], rows[j][3]);
      for (let j = i + 1; j < end && rows[j][0] - time <= window; j++)
        add(rows[j][0], rows[j][1], rows[j][2], rows[j][3]);
      for (
        let j = start + 1;
        j < end && time + rows[j][0] - 2 * first[0] <= window;
        j++
      )
        add(
          2 * first[0] - rows[j][0],
          2 * first[1] - rows[j][1],
          2 * first[2] - rows[j][2],
          2 * first[3] - rows[j][3],
        );
      for (
        let j = end - 2;
        j >= start && 2 * last[0] - time - rows[j][0] <= window;
        j--
      )
        add(
          2 * last[0] - rows[j][0],
          2 * last[1] - rows[j][1],
          2 * last[2] - rows[j][2],
          2 * last[3] - rows[j][3],
        );
      const dx = sx / sum,
        dy = sy / sum,
        angle = (0.55 * sr) / sum;
      const margin = Math.max(
        2 * Math.abs(dx) + Math.abs(angle) / aspect,
        2 * Math.abs(dy) + Math.abs(angle) * aspect,
      );
      const k = 0.45 / Math.hypot(0.45, margin);
      path.push([
        time,
        dx * k,
        dy * k,
        angle * k,
        0,
        2,
        cut,
        1,
        1 / (1 - margin * k),
        125,
      ]);
    }
  }
  return path;
}
