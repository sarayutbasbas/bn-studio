import { defaults, renderer } from "./engine";

// Parse in file order without keeping millions of split rows on mobile.
export async function readCube(file: File) {
  if (file.size > 100 * 1024 ** 2) throw Error("ไฟล์เกิน 100 MB");
  let n = 0,
    one = false,
    count = 0,
    data: Uint8Array;
  let low = [0, 0, 0],
    high = [1, 1, 1];
  const fail = () => {
    throw Error("ข้อมูล .cube ไม่ถูกต้องหรือเป็น LUT แบบผสม");
  };
  const byte = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  const text = await file.text();
  for (const [row] of text.matchAll(/[^\r\n]+/g)) {
    const line = row.split("#", 1)[0].trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    const key = parts[0].toUpperCase();
    if (key === "TITLE") continue;
    if (key === "LUT_3D_SIZE" || key === "LUT_1D_SIZE") {
      if (n) fail();
      one = key === "LUT_1D_SIZE";
      n = Number(parts[1]);
      if (!Number.isInteger(n) || n < 2 || n > (one ? 65536 : 128))
        throw Error("รองรับ 3D ขนาด 2–128 หรือ 1D ขนาด 2–65536");
      data = new Uint8Array(4 * (one ? n : n ** 3));
    } else if (key === "DOMAIN_MIN" || key === "DOMAIN_MAX") {
      if (parts.length !== 4) fail();
      if (key === "DOMAIN_MIN") low = parts.slice(1).map(Number);
      else high = parts.slice(1).map(Number);
    } else if (/^LUT_[13]D_INPUT_RANGE$/.test(key)) {
      low = Array(3).fill(Number(parts[1]));
      high = Array(3).fill(Number(parts[2]));
    } else {
      if (!n || parts.length !== 3 || count >= data.length) fail();
      for (const part of parts) {
        const value = Number(part);
        if (!Number.isFinite(value)) fail();
        data[count++] = byte(value);
      }
      data[count++] = 255;
    }
  }
  if (
    !n ||
    count !== data.length ||
    low.some(
      (x, i) =>
        !Number.isFinite(x) || !Number.isFinite(high[i]) || x >= high[i],
    )
  )
    fail();
  if (one) {
    const size = 65;
    const table = new Uint8Array(size ** 3 * 4);
    for (let i = 0; i < size ** 3; i++) {
      let index = i;
      for (let c = 0; c < 3; c++) {
        const t = ((index % size) / (size - 1)) * (n - 1),
          k = Math.floor(t);
        const a = data[k * 4 + c],
          b = data[Math.min(n - 1, k + 1) * 4 + c];
        table[i * 4 + c] = Math.round(a + (t - k) * (b - a));
        index = Math.floor(index / size);
      }
      table[i * 4 + 3] = 255;
    }
    data = table;
    n = size;
  }
  return { name: file.name, n, data, low, high };
}

export function bakePixels(n:number,settings, lut?, grades?: any[]) {
  const input = document.createElement("canvas");
  input.width = n * n;
  input.height = n;
  input.getContext("2d")!.fillRect(0, 0, input.width, input.height);
  const output = document.createElement("canvas");
  const draw = renderer(output);
  const gl = output.getContext("webgl2")!;
  const pixels = new Uint8Array(n ** 3 * 4);
  try {
    const passes = (grades ?? [settings]).map((node, i) => ({
      ...defaults,
      ...node,
      curves: node.curves ?? defaults.curves,
      bakeSize: i === 0 ? n : 0,
      sharp: 0,
      noise: 0,
      clarity: 0,
      textureAmt: 0,
      fullBlur: 0,
      blur: 0,
      vignette: 0,
      grain: 0,
      halation: 0,
      glow: 0,
    }));
    draw(
      input,
      passes[0],
      lut,
      -1,
      false,
      -1,
      0,
      undefined,
      -1,
      grades ? passes : undefined,
    );
    gl.readPixels(0, 0, n * n, n, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() || !pixels[3]) throw Error("สร้าง LUT ไม่สำเร็จ");
  } finally {
    draw.dispose();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  // The final GPU pass flips the lattice vertically when sampling a prior pass.
  if (grades?.length > 1) {
    const src = pixels.slice(),
      stride = n * n * 4;
    for (let y = 0; y < n; y++)
      pixels.set(
        src.subarray(y * stride, (y + 1) * stride),
        (n - 1 - y) * stride,
      );
  }
  return pixels;
}
export function downloadCube(name: string, settings, lut?, grades?: any[]) {
  const pixels=bakePixels(33,settings,lut,grades);
  const lines = [
    'TITLE "StudioBN"',
    "LUT_3D_SIZE 33",
    "DOMAIN_MIN 0 0 0",
    "DOMAIN_MAX 1 1 1",
  ];
  const codes = Array.from({ length: 256 }, (_, i) => (i / 255).toFixed(6));
  for (let i = 0; i < pixels.length; i += 4)
    lines.push(
      [codes[pixels[i]], codes[pixels[i + 1]], codes[pixels[i + 2]]].join(" "),
    );
  const link = document.createElement("a");
  link.download = name.replace(/[\\/]/g, "-").replace(/\.cube$/i, "") + ".cube";
  link.href = URL.createObjectURL(
    new Blob([lines.join("\n") + "\n"], { type: "application/octet-stream" }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
