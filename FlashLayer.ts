// Keep only low-frequency luminance differences. No AI colour, texture or
// displacement is sampled when drawing the photo.
export function flashLight(original: ImageBitmap, result: ImageBitmap|OffscreenCanvas) {
  const scale=32/Math.max(original.width,original.height);
  const w=Math.max(1,Math.round(original.width*scale));
  const h=Math.max(1,Math.round(original.height*scale));
  const map=new OffscreenCanvas(w,h);
  const ctx=map.getContext("2d",{willReadFrequently:true})!;
  function sample(image: ImageBitmap|OffscreenCanvas){
    ctx.clearRect(0,0,w,h);
    ctx.imageSmoothingQuality="high";
    const s=Math.max(w/image.width,h/image.height);
    ctx.drawImage(image,(w-image.width*s)/2,(h-image.height*s)/2,image.width*s,image.height*s);
    return ctx.getImageData(0,0,w,h).data;
  }
  const src=sample(original), ai=sample(result);
  const field=new Float32Array(w*h);
  for(let i=0;i<field.length;i++){
    const j=i*4;
    const d=.213*(ai[j]-src[j])+.715*(ai[j+1]-src[j+1])+.072*(ai[j+2]-src[j+2]);
    field[i]=Math.max(-52,Math.min(66,d));
  }
  // Suppress shifted feature edges and isolated highlights before upscaling.
  const pixels=ctx.createImageData(w,h);
  const weights=[1,4,6,4,1];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let d=0;
    for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){
      const row=Math.max(0,Math.min(h-1,y+v));
      const col=Math.max(0,Math.min(w-1,x+u));
      d+=field[row*w+col]*weights[v+2]*weights[u+2]/256;
    }
    const j=(y*w+x)*4;
    pixels.data[j]=pixels.data[j+1]=pixels.data[j+2]=d>0?255:0;
    pixels.data[j+3]=Math.min(105,Math.abs(d)*1.8);
  }
  ctx.putImageData(pixels,0,0);
  return map;
}

// The unedited preview already has EXIF orientation applied. Never upload the
// editor canvas (it may include a previous flash, masks or crop handles).
const flashInputs=new WeakMap<ImageBitmap,Blob>();
export async function flashInput(source:ImageBitmap){
  const cached=flashInputs.get(source);
  if(cached)return cached;
  const k=Math.min(1,1536/Math.max(source.width,source.height));
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(source.width*k)),Math.max(1,Math.round(source.height*k)));
  try{
    const ctx=canvas.getContext("2d")!;
    ctx.imageSmoothingQuality="high";
    ctx.drawImage(source,0,0,canvas.width,canvas.height);
    const blob=await canvas.convertToBlob({type:"image/jpeg",quality:.93});
    if(!blob.size || blob.type!=="image/jpeg")throw Error("เตรียมภาพไม่ได้");
    flashInputs.set(source,blob);
    return blob;
  }finally{
    canvas.width=canvas.height=1;
  }
}

export function decodeFlash(layer:ArrayBuffer | {format:"flash-color";data:ArrayBuffer}) {
  return createImageBitmap(new Blob([layer instanceof ArrayBuffer ? layer : layer.data]));
}

// Store small light grids directly in the edit record. Unlike encoded photos,
// the grid is ready for the first render, including after offline reopening.
export function packLight(map:OffscreenCanvas) {
  const {width,height}=map;
  const data=map.getContext("2d")!.getImageData(0,0,width,height).data;
  return {format:"light-rgba",width,height,data};
}

export function unpackLight(grid:ReturnType<typeof packLight>) {
  const map=new OffscreenCanvas(grid.width,grid.height);
  map.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(grid.data),grid.width,grid.height),0,0);
  return map;
}

export function flashSource(original:ImageBitmap, result:ImageBitmap|OffscreenCanvas, amount:number, lightOnly=false, fullColor=false) {
  if (!result || !amount) return original;
  const {width,height}=original;
  const canvas=new OffscreenCanvas(width,height);
  const ctx=canvas.getContext("2d")!;
  ctx.drawImage(original,0,0);
  ctx.globalAlpha=Math.min(1,amount/100);
  if(fullColor){
    // Keep a single uniform scale if the generator rounded the output dimensions.
    const scale=Math.max(width/result.width,height/result.height);
    const w=result.width*scale,h=result.height*scale;
    ctx.imageSmoothingQuality="high";
    ctx.drawImage(result,(width-w)/2,(height-h)/2,w,h);
  } else {
    ctx.globalCompositeOperation="overlay";
    ctx.drawImage(lightOnly?result:flashLight(original,result),0,0,width,height);
  }
  ctx.globalCompositeOperation="destination-in";
  ctx.globalAlpha=1;
  ctx.drawImage(original,0,0);
  return canvas.transferToImageBitmap();
}

// Pre-scale both layers once per gesture. The renderer uploads this mutable
// canvas using the original image's dimensions for crop, masks and landmarks.
export function flashDrag(original:ImageBitmap,result:ImageBitmap|OffscreenCanvas,limit:number,patch?:ImageData) {
  const k=Math.min(1,limit/Math.max(original.width,original.height));
  const width=Math.max(1,Math.round(original.width*k)),height=Math.max(1,Math.round(original.height*k));
  const scale=Math.max(width/result.width,height/result.height);
  const w=result.width*scale,h=result.height*scale;
  const base=new OffscreenCanvas(width,height), light=new OffscreenCanvas(width,height);
  base.getContext("2d")!.drawImage(original,0,0,width,height);
  light.getContext("2d")!.drawImage(result,(width-w)/2,(height-h)/2,w,h);
  const overlay=patch && new OffscreenCanvas(patch.width,patch.height);
  if(overlay)overlay.getContext("2d")!.putImageData(patch,0,0);
  const output=new OffscreenCanvas(width,height);
  const ctx=output.getContext("2d")!;
  return (amount:number)=>{
    ctx.globalCompositeOperation="copy";
    ctx.drawImage(base,0,0);
    ctx.globalCompositeOperation="source-over";
    ctx.globalAlpha=Math.min(1,amount/100);
    ctx.drawImage(light,0,0);
    ctx.globalAlpha=1;
    ctx.globalCompositeOperation="destination-in";
    ctx.drawImage(base,0,0);
    ctx.globalCompositeOperation="source-over";
    if(overlay)ctx.drawImage(overlay,0,0,width,height);
    return output;
  };
}
