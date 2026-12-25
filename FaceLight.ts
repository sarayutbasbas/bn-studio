// One square tile per face in the source photo. XYZ share the same physical
// scale (MediaPipe z is in image-width units and points away from the viewer).
const N = 192;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

function smooth(src: Float32Array, r: number) {
  const tmp = new Float32Array(N * N);
  for (const step of [1, N]) {
    const dest = step === 1 ? tmp : src,
      input = step === 1 ? src : tmp;
    for (let row = 0; row < N; row++) {
      const start = step === 1 ? row * N : row;
      let sum = 0;
      for (let x = -r; x < N; x++) {
        if (x + r < N) sum += input[start + (x + r) * step];
        if (x > r) sum -= input[start + (x - r - 1) * step];
        if (x >= 0) dest[start + x * step] = sum / (2 * r + 1);
      }
    }
  }
}
// Fit a low-frequency light field to the visible normals. Centering removes
// the average skin brightness. Reject clipped pixels and downweight outliers.
function ambientField(tile: Uint8Array, rgba: Uint8ClampedArray) {
  const samples:number[][]=[];
  let mean=0;
  for(let i=0;i<tile.length;i+=16){
    if(tile[i+3]<245 || rgba[i+3]<250) continue;
    const l=(.213*rgba[i]+.715*rgba[i+1]+.072*rgba[i+2])/255;
    if(l<.055 || l>.965) continue;
    samples.push([tile[i]/127.5-1,tile[i+1]/127.5-1,l]);
    mean+=l;
  }
  if(samples.length<64)return [0,0,.55,0];
  mean/=samples.length;
  let w=0,x=0,y=0,l=0,xx=0,yy=0,xy=0,xl=0,yl=0;
  for(const [a,b,c] of samples){
    const k=1/(1+((c-mean)/.18)**2);
    w+=k;x+=k*a;y+=k*b;l+=k*c;
    xx+=k*a*a;yy+=k*b*b;xy+=k*a*b;xl+=k*a*c;yl+=k*b*c;
  }
  xx+=.035*w-x*x/w; yy+=.035*w-y*y/w; xy-=x*y/w;
  xl-=x*l/w; yl-=y*l/w;
  const det=xx*yy-xy*xy;
  const dx=(xl*yy-yl*xy)/det, dy=(yl*xx-xl*xy)/det;
  const scale=Math.min(1,.28/Math.max(.001,Math.hypot(dx,dy)));
  return [dx*scale,dy*scale,l/w,(dx*x+dy*y)*scale/w];
}

// Store one low-frequency 32x32 illumination field per face. Reject extreme
// tones, then normalize the blur by valid surface area near the contour.
const GRID = 32;
export function sourceShading(tile: Uint8Array, rgba: Uint8ClampedArray, mean:number) {
  const weights=new Float32Array(N*N), light=new Float32Array(N*N);
  for(let i=0;i<light.length;i++){
    const j=i*4;
    if(tile[j+3]<200 || rgba[j+3]<240) continue;
    const y=(.213*rgba[j]+.715*rgba[j+1]+.072*rgba[j+2])/255;
    if(y<.045 || y>.97) continue;
    const w=1/(1+((y-mean)/.23)**4);
    weights[i]=w;
    light[i]=w*(y-mean);
  }
  for(const radius of [8,7,6]){
    smooth(weights,radius);
    smooth(light,radius);
  }
  const map=new Uint8Array(GRID*GRID*4);
  for(let r=0;r<GRID;r++) for(let c=0;c<GRID;c++){
    const i=(r*6+3)*N+c*6+3, j=(r*GRID+c)*4;
    const delta=light[i]/Math.max(.001,weights[i]);
    map[j]=Math.round(128+127*Math.max(-1,Math.min(1,delta/.32)));
    map[j+1]=Math.round(255*clamp(weights[i]*2));
  }
  return map;
}

export function faceLightMap(faces, edges, img) {
  const contacts:number[]=[], ambient:number[]=[], eyes:number[]=[];
  const meter=new OffscreenCanvas(N,N);
  meter.width=meter.height=N;
  const ctx=meter.getContext("2d",{willReadFrequently:true})!;
  const boxes: number[] = [];
  const fields:Uint8Array[]=[];
  const tiles: Uint8Array[] = [];
  const aspect = img.height / img.width;
  for (const { mesh } of faces.slice(0, 10)) {
    if (!mesh?.length) continue;
    const xs = mesh.map((p) => p.x),
      ys = mesh.map((p) => p.y * aspect);
    const x0 = Math.min(...xs),
      y0 = Math.min(...ys),
      x1 = Math.max(...xs),
      y1 = Math.max(...ys);
    const size = Math.max(x1 - x0, y1 - y0) * 1.36;
    if (!Number.isFinite(size) || size < 0.01) continue;
    const u = (x0 + x1 - size) / 2,
      v = (y0 + y1 - size) / 2;
    const points = mesh.map((p) => [
      ((p.x - u) * N) / size,
      ((p.y * aspect - v) * N) / size,
      -p.z / size,
    ]);
    // Extend the upper contour toward the hairline along the tilted face axis.
    const up = points[10].map((v,i) => v - points[152][i]);
    for (const [id,amount] of [[103,.022],[67,.052],[109,.073],[10,.08],
                               [338,.073],[297,.052],[332,.022]]) {
      points[id][0] += up[0]*amount;
      points[id][1] += up[1]*amount;
    }
    const z = new Float32Array(N * N).fill(-Infinity);
    // Rasterize the visible surface with a z-buffer, including turned heads.
    for (let k = 0; k + 2 < edges.length; k += 3) {
      const [ax, ay, az] = points[edges[k].start];
      const [bx, by, bz] = points[edges[k].end];
      const [cx, cy, cz] = points[edges[k + 1].end];
      const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(det) < 1e-5) continue;
      for (
        let y = Math.floor(Math.min(ay, by, cy));
        y <= Math.max(ay, by, cy);
        y++
      )
        for (
          let x = Math.floor(Math.min(ax, bx, cx));
          x <= Math.max(ax, bx, cx);
          x++
        ) {
          const dx = x + 0.5 - ax,
            dy = y + 0.5 - ay;
          const b = (dx * (cy - ay) - dy * (cx - ax)) / det;
          const c = (dy * (bx - ax) - dx * (by - ay)) / det;
          if (b >= 0 && c >= 0 && b + c <= 1)
            z[y * N + x] = Math.max(
              z[y * N + x],
              az + b * (bz - az) + c * (cz - az),
            );
        }
    }
    // Bridge the openings at the eyes and mouth instead of casting their rims.
    const weight = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      let last = -1;
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        if (!Number.isFinite(z[i])) {
          z[i] = 0;
          continue;
        }
        if (last >= 0 && x - last < N * 0.32) {
          const a = y * N + last;
          for (let j = a + 1; j < i; j++) {
            z[j] = z[a] + ((z[i] - z[a]) * (j - a)) / (i - a);
            weight[j] = 1;
          }
        }
        weight[i] = 1;
        last = x;
      }
    }
    for (const r of [2, 2, 1]) {
      smooth(z, r);
      smooth(weight, r);
    }
    for (let i = 0; i < z.length; i++) z[i] /= Math.max(0.001, weight[i]);
    const tile = new Uint8Array(N * N * 4);
    for (let i = N + 1; i < z.length - N - 1; i++) {
      if (!weight[i]) continue;
      const nx = ((z[i - 1] - z[i + 1]) * N) / 2,
        ny = ((z[i - N] - z[i + N]) * N) / 2;
      const len = Math.hypot(nx, ny, 1);
      tile[4 * i] = Math.round(127.5 * (1 + nx / len));
      tile[4 * i + 1] = Math.round(127.5 * (1 + ny / len));
      tile[4 * i + 2] = Math.round(255 * clamp(0.5 + z[i]));
      tile[4 * i + 3] = Math.round(255 * weight[i]);
    }
    ctx.clearRect(0,0,N,N);
    ctx.drawImage(img,u*img.width,v*img.width,size*img.width,size*img.width,0,0,N,N);
    const rgba=ctx.getImageData(0,0,N,N).data;
    const field=ambientField(tile,rgba);
    ambient.push(...field);
    fields.push(sourceShading(tile,rgba,field[2]));
    // Iris center/radius and upper/lower lid segment, all in tile coordinates.
    for(const [id,top,bottom] of [[468,159,145],[473,386,374]]){
      if(!points[id+4]) { eyes.push(0,0,0,0,0,0,0,0); continue; }
      const [x,y]=points[id], a=points[top], b=points[bottom];
      const radius=points.slice(id+1,id+5).reduce((r,p)=>r+Math.hypot(p[0]-x,p[1]-y),0)/4;
      const gap=Math.hypot(a[0]-b[0],a[1]-b[1]);
      eyes.push(x/N,y/N,radius/N,clamp((gap/Math.max(.001,radius)-.52)*2),
        a[0]/N,a[1]/N,b[0]/N,b[1]/N);
    }
    const axis=Math.max(.01,Math.hypot(up[0],up[1]));
    contacts.push(points[152][0]/N,points[152][1]/N,up[0]/axis,up[1]/axis);
    boxes.push(u, v / aspect, size, size / aspect);
    tiles.push(tile);
  }
  // Pack six fields side by side below the geometry, reusing its sampler.
  const h=N*tiles.length+GRID*Math.ceil(tiles.length/(N/GRID));
  const pixels = new Uint8Array(h*N*4);
  fields.forEach((field,i)=>{
    const start=N*tiles.length+Math.floor(i/6)*GRID;
    for(let y=0;y<GRID;y++){
      pixels.set(field.subarray(y*GRID*4,(y+1)*GRID*4),((start+y)*N+i%6*GRID)*4);
    }
  });
  tiles.forEach((tile, i) => pixels.set(tile, i * N * N * 4));
  return { version:5, contacts, ambient, eyes, pixels, boxes, w: N, h };
}
