// Stable, one-based recipe IDs. Zero leaves the original image untouched.
export const collections = [
  "ฝุ่น",
  "กระดาษ",
  "แสงแฟลร์",
  "นิตยสาร",
  "VCR",
  "รอยขีดข่วน",
  "โบเก้",
  "ประกาย",
  "ฝน",
  "ฟิล์ม",
  "Classic Light Hits",
  "Anamorphic Light Hits",
  "Soft Light",
  "หิมะ",
  "แฟลร์แสงอาทิตย์",
  "แฟลร์ปริซึม",
];
export const variants = 8;
export function surface(id: number, w: number, h: number, padded = false) {
  const canvas = new OffscreenCanvas(padded ? w * 3 : w, padded ? h * 3 : h),
    c = canvas.getContext("2d")!;
  const group = Math.floor((id - 1) / variants),
    v = (id - 1) % variants;
  let seed = 234765 + id * 937;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const W = 1200,
    H = 1500,
    boost = w < 300 ? 2.8 : 1;
  if (padded) c.translate(w, h);
  c.scale(w / W, h / H);
  const warm = ["#fff2cd", "#ffc783", "#ff874d", "#ffd6b5"];
  const cool = ["#aaeaff", "#899bff", "#89f6db", "#e1b2ff"];
  const palette = [
    warm,
    cool,
    ["#ff7586", "#ffc1eb", "#ffe990"],
    ["#ffffff", "#dbf2ff"],
    [...cool, ...warm],
    ["#ffc969", "#ed7a31"],
    ["#8eeaff", "#ff6698"],
    ["#b2ffd0", "#ffe56b"],
  ][v];
  const pick = () => palette[Math.floor(rand() * palette.length)];
  function oval(x, y, a, b, color, opacity, angle = 0) {
    c.beginPath();
    c.ellipse(x, y, a, b, angle, 0, Math.PI * 2);
    c.fillStyle = color;
    c.globalAlpha = opacity;
    c.fill();
  }
  function glow(x, y, a, b, color, opacity, angle = 0) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(a, b);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(0.4, color + "88");
    g.addColorStop(1, color + "00");
    c.globalAlpha = opacity;
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  function line(x, y, u, t, color, width, opacity) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, t);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.globalAlpha = opacity;
    c.stroke();
  }
  function dust(count) {
    for (let i = 0; i < count; i++) {
      const x = rand() * W,
        y = rand() * H,
        r = (0.28 + rand() ** 6 * 1.6) * boost;
      oval(
        x,
        y,
        r,
        r * (0.5 + rand()),
        "#ffffff",
        0.15 + rand() * 0.7,
        rand() * 3,
      );
      if (i % 43 === 0) {
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(
          x + rand() * 26 - 13,
          y - 15,
          x - 10,
          y + 9,
          x + rand() * 20 - 10,
          y + 12,
        );
        c.lineWidth = 0.96 * boost;
        c.strokeStyle = "#ffffff";
        c.stroke();
      }
    }
  }
  if (group === 0) {
    dust([900, 2800, 480, 1600, 4700, 240, 1200, 3600][v]);
    if (v === 3 || v === 6)
      glow(v === 3 ? 60 : 1100, 680, 53, 1200, "#ffb47c", 0.34);
    if (v % 2)
      for (let i = 0; i < 220; i++)
        glow(
          rand() * W,
          rand() * H,
          rand() * 7 + 2,
          rand() * 7 + 2,
          "#fffade",
          0.22,
        );
  } else if (group === 1) {
    c.fillStyle = [
      "#eadcc0",
      "#ccc4af",
      "#e9ddd2",
      "#ffe3b0",
      "#c0cace",
      "#cda679",
      "#dfcec8",
      "#b8ac9e",
    ][v];
    c.globalAlpha = 0.15;
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < (w < 300 ? 3600 : 24000); i++) {
      const x = rand() * W,
        y = rand() * H,
        t = rand() * 6,
        l = rand() * (v % 2 ? 15 : 5);
      line(
        x,
        y,
        x + l * Math.cos(t),
        y + l * Math.sin(t),
        rand() < 0.55 ? "#604231" : "#fffbea",
        boost * (0.4 + rand()),
        rand() * 0.28,
      );
    }
    if (v === 2 || v === 5 || v === 7)
      for (let i = 0; i < 2 + v; i++) {
        const x = rand() * W,
          dx = (rand() - 0.5) * 420;
        line(x, 0, x + dx, H, "#402b16", 11, 0.16);
        line(x + 6, 0, x + dx + 6, H, "#ffffff", 4, 0.48);
      }
    if (v === 4 || v === 6)
      for (let y = 0; y < H; y += v === 4 ? 48 : 14)
        line(0, y, W, y, "#504236", 1.4, 0.23);
  } else if (group === 2) {
    const x = [0, 1200, 50, 1100, 650, 1190, 300, 940][v],
      y = [1200, 240, 100, 1200, 0, 780, 1350, 110][v];
    glow(x, y, v === 5 ? 170 : 890, v === 5 ? 1700 : 800, pick(), 0.72);
    glow(x, y, 300, 320, "#fff4da", 0.68);
    for (let i = 0; i < 6; i++) {
      const t = rand() * 1.65,
        r = rand() * 106 + 10;
      glow(x + (600 - x) * t, y + (750 - y) * t, r * 2, r * 2, pick(), 0.22);
    }
    if (v % 2) glow(x, y, 1650, 36, "#e5efff", 0.63, -0.09);
  } else if (group === 3) {
    // Glossy folds with narrow reflected highlights and a broad soft shoulder.
    for (let i = 0; i < 5 + v; i++) {
      const x = rand() * W,
        y = rand() * H,
        r = 140 + rand() * 600,
        a = ((v % 4) - 1.5) * 0.42 + rand() * 0.36;
      glow(x, y, r * 0.36, r * 1.8, "#e7efff", 0.16, a);
      c.save();
      c.translate(x, y);
      c.rotate(a);
      const b = 10 + rand() * 70;
      c.beginPath();
      c.moveTo(0, -r);
      c.bezierCurveTo(-b, r * 0.35, b, r * 0.55, 0, r);
      c.bezierCurveTo(b * 1.4, r * 0.6, -b * 0.86, r * 0.3, 0, -r);
      const g = c.createLinearGradient(0, -r, 0, r);
      ["#ffffff00", "#ffffff24", "#ffffffee", "#ffffff0a", "#ffffff00"].forEach(
        (color, i) => g.addColorStop(i / 4, color),
      );
      c.globalAlpha = 0.94;
      c.fillStyle = g;
      c.fill();
      c.restore();
    }
  } else if (group === 4) {
    for (let y = 0; y < H; y += 4 + v) line(0, y, W, y, "#02020a", 1.8, 0.27);
    for (let i = 0; i < 5 + v * 3; i++) {
      const y = rand() * H;
      glow(rand() * W, y, 1050, rand() * 56 + 5, pick(), 0.21);
      for (let j = 0; j < 45; j++) {
        const x = rand() * W,
          t = y + rand() * 9;
        line(x, t, x + rand() * 72, t, "#ffffff", 1, rand() * 0.34);
      }
    }
  } else if (group === 5) {
    dust(260 + v * 108);
    for (let i = 0; i < [8, 32, 90, 14, 5, 56, 120, 20][v]; i++) {
      let x = rand() * W,
        y = rand() * H;
      const a =
          v % 3 === 0
            ? rand() * Math.PI
            : Math.PI * 0.5 + (v === 1 ? 0.02 : 0.64) * rand(),
        n = 10 + rand() * (v === 2 ? 15 : 108);
      for (let j = 0; j < n; j++) {
        const u = x + Math.cos(a) * 9 + rand() * 2 - 1,
          t = y + Math.sin(a) * 9 + rand() * 2 - 1;
        line(
          x,
          y,
          u,
          t,
          "#ffffff",
          boost * (0.32 + rand()),
          rand() * 0.8 * Math.sin((j / n) * Math.PI),
        );
        x = u;
        y = t;
      }
    }
  } else if (group === 6) {
    for (let i = 0; i < 28 + v * 4; i++) {
      const x = rand() * W,
        y = rand() * H,
        r = 12 + rand() ** 2 * 118,
        color = pick();
      // Cat-eye falloff towards the corners, with a wide out-of-focus shoulder.
      const edge = Math.hypot((x-600)/600, (y-750)/750);
      const opacity = Math.min(1, edge ** 2) * (.22 + rand() * .42);
      const angle = Math.atan2(y-750, x-600);
      c.save();
      c.translate(x,y);
      c.rotate(angle);
      c.scale(r*(1-.23*edge),r);
      const disk = c.createRadialGradient(0,0,0,0,0,1.55);
      disk.addColorStop(0,color+"e0");
      disk.addColorStop(.32,color+"c4");
      disk.addColorStop(.55+rand()*.12,color+"78");
      disk.addColorStop(.79,color+"19");
      disk.addColorStop(1,color+"00");
      c.globalAlpha=opacity;
      c.fillStyle=disk;
      c.fillRect(-1.55,-1.55,3.1,3.1);
      c.restore();
    }
  } else if (group === 7) {
    dust(260);
    for (let i = 0; i < 28 + v * 9; i++) {
      const x = rand() * W,
        y = rand() * H,
        r = 10 + rand() ** 3 * 68,
        color = pick();
      glow(x, y, r, r, color, 0.37);
      for (let j = 0; j < 2 + (v % 3); j++)
        glow(
          x,
          y,
          r,
          1.4 + r * 0.035,
          "#ffffff",
          0.95,
          (j * Math.PI) / (2 + (v % 3)) + v * 0.23,
        );
    }
  } else if (group === 8) {
    for (let i = 0; i < 580 + v * 160; i++) {
      const x = rand() * W,
        y = rand() * H,
        r = rand() ** 3 * 7 + 1;
      if (v % 2 === 0)
        line(
          x,
          y,
          x + (v - 3) * r * 1.3,
          y + r * 9,
          "#eefaff",
          boost * r * 0.19,
          rand() * 0.4,
        );
      else {
        oval(x, y, r, r * 1.32, "#162439", 0.17);
        oval(
          x - r * 0.25,
          y - r * 0.66,
          r * 0.53,
          r * 0.26,
          "#ffffff",
          0.61,
          -0.38,
        );
      }
    }
  } else if (group === 13) {
    // Distant flakes are fine and sharp. Near flakes catch more light and defocus.
    const count = [460, 1100, 380, 840, 1450, 230, 2000, 760][v];
    const wind = [0, 0.2, -0.12, 0.55, -0.72, 0, 0.38, -0.28][v];
    const size = [1, 0.8, 1.9, 1.3, 0.9, 2.6, 0.7, 1.55][v];
    for (let i = 0; i < count; i++) {
      const x = rand() * W,
        y = rand() * H,
        near = rand() ** 5;
      const radius =
        (0.55 + rand() * 1.45 + near * 6) * size * Math.sqrt(boost);
      const color = v === 7 ? "#fff5df" : v === 6 ? "#cdeaff" : "#f7fcff";
      const strength = 0.34 + rand() * 0.65;
      if (v === 4 || v === 3) {
        const length = radius * (v === 4 ? 8 : 3);
        line(
          x,
          y,
          x + wind * length,
          y + length,
          color,
          radius * 0.68,
          strength * 0.68,
        );
      }
      if (near > 0.68 || v === 5)
        glow(x, y, radius * 2.5, radius * 2.7, color, strength * 0.74);
      else {
        oval(
          x,
          y,
          radius,
          radius * (1.08 + Math.abs(wind)),
          color,
          strength,
          -wind,
        );
        if (radius > 3) glow(x, y, radius * 2, radius * 2, color, 0.25);
      }
    }
    if (v === 6 || v === 7)
      glow(480, 0, 1430, 1100, v === 6 ? "#aecaff" : "#ffe4c1", 0.22);
  } else if (group === 14 || group === 15) {
    const x = [80,1080,560,1150,340,45,990,720][v];
    const y = [160,320,30,1040,420,900,90,1270][v];
    const angle = Math.atan2(750-y,600-x);
    const sun = group === 14;
    const tint = sun ? warm[v%4] : pick();
    glow(x,y,930,920,tint,sun ? .66 : .37);
    glow(x,y,270,270,tint,.8);
    glow(x,y,100,100,"#fffdf6",1);
    if (sun) {
      const blades = 4 + v%4;
      for(let j=0;j<blades;j++)
        glow(x,y,290+rand()*520,6+rand()*15,"#fff9e6",.64,angle+j*Math.PI/blades);
      for(let j=0;j<9;j++)
        glow(x+320*Math.cos(angle),y+320*Math.sin(angle),960,30+rand()*70,tint,.09,angle+rand()-.5);
    } else {
      const spectrum = ["#ff6674","#ffb456","#ffef9e","#7affc8","#5acbff","#a68aff"];
      spectrum.forEach((color,j)=>{
        const shift=(j-2.5)*(16+v*4);
        glow(x-Math.sin(angle)*shift,y+Math.cos(angle)*shift,900,46,color,.36,angle+shift*.001);
      });
    }
    for(let j=0;j<7;j++){
      const t=.31+j*.26+rand()*.13, r=14+rand()**2*148;
      glow(x+(600-x)*t,y+(750-y)*t,r,r*1.22,j%2?tint:pick(),.12+rand()*.22,angle);
    }
  } else if (group >= 10) {
    const tint = [
      "#ffebd8",
      "#ffaf45",
      "#a5d3ff",
      "#ffc777",
      "#d1edff",
      "#ff86ae",
      "#aec1ff",
      "#f36a2c",
    ][v];
    const x = [360, 220, 170, 870, 630, 1050, 250, 920][v],
      y = [390, 180, 210, 330, 660, 870, 1230, 1080][v];
    const angle = Math.atan2(750 - y, 600 - x);
    const radius = group === 12 ? 1050 : group === 11 ? 450 : v < 2 ? 860 : 610;
    glow(x, y, radius, radius, tint, group === 12 ? 0.53 : 0.68);
    if (group === 12) {
      glow(x, y, 560, 610, "#fff2df", 0.23);
      glow(W - x, H - y, 840, 780, cool[v % 4], 0.16);
    } else {
      if (group === 11) {
        const tilt = ((v % 4) - 1.5) * 0.04;
        for (const thickness of [110, 28, 5])
          glow(x, y, 1440, thickness, tint, 0.56, tilt);
        for (let i = 0; i < 9; i++)
          glow(
            x + rand() * 1400 - 700,
            y + rand() * 60 - 30,
            rand() * 230 + 50,
            rand() * 6 + 2,
            "#ffffff",
            0.32,
            tilt,
          );
      } else if (v >= 2) {
        for (let i = 0; i < 48; i++) {
          const a = angle + (rand() - 0.5) * 1.04,
            len = 160 + rand() * 550;
          glow(
            x + Math.cos(a) * len * 0.48,
            y + Math.sin(a) * len * 0.48,
            len * 0.63,
            4 + rand() * 19,
            tint,
            0.04 + rand() * 0.08,
            a,
          );
        }
        for (let i = 0; i < 4; i++)
          glow(
            x,
            y,
            280 + rand() * 160,
            8,
            "#ffffff",
            0.59,
            angle + (i * Math.PI) / 4,
          );
      }
      for (let i = 0; i < 7; i++) {
        const d = 210 + rand() * 1050,
          r = (v < 2 ? 10 : 52) * rand() + 3;
        const u = x + Math.cos(angle) * d,
          t = y + Math.sin(angle) * d;
        glow(u, t, r * 1.6, r * 1.6, pick(), 0.32);
        glow(u + 4, t + 3, r, r, "#bcff69", 0.38);
      }
      glow(x, y, radius * 0.42, radius * 0.42, "#fff8eb", 0.85);
      glow(x, y, 98, 104, "#ffffff", 1);
    }
  } else {
    dust(690);
    const x = v % 2 ? W : 0;
    glow(x, H * rand(), 155 + v * 43, 1600, pick(), 0.72);
    for (const edge of [0, W]) {
      line(edge, 0, edge, H, "#120e0b", 108, 0.82);
      for (let y = 18; y < H; y += 84) {
        c.globalAlpha = 0.84;
        c.fillStyle = "#ffeed1";
        c.fillRect(edge === 0 ? 10 : W - 42, y, 32, 46);
      }
    }
  }
  return canvas;
}

export const surfaceDefaults = {
  surfaceOpacity: 100,
  surfaceLight: 0,
  surfaceContrast: 0,
  surfaceHue: 0,
  surfaceTemp: 0,
  surfaceTint: 0,
  surfaceSat: 0,
  surfaceSoft: 0,
  surfaceX: 0,
  surfaceY: 0,
  surfaceScale: 100,
  surfaceRotation: 0,
  surfaceFlipX: 0,
  surfaceFlipY: 0,
};
export function surfaceSettings(a) {
  const settings = {
    ...surfaceDefaults,
    surfaceId: a.surfaceId || 0,
    surfaceStrokes: a.surfaceStrokes,
  };
  for (const key of Object.keys(surfaceDefaults))
    settings[key] = a[key] ?? surfaceDefaults[key];
  return settings;
}
