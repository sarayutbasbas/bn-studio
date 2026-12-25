import {bounds} from "./geometry";

// Reproject local edits through the same placement as the unfiltered photo.
// Global adjustments stay in the recipe and render once on the entire frame.
export async function expandEdits(a,img,{ratio,x,y,w,angle}) {
  const width=a.rotation%180 ? img.height : img.width;
  const k=w/width;
  const matrix=new DOMMatrix().translate(x,y).scale(k,k*ratio)
    .rotate(angle).scale(a.mirror?-1:1,1).rotate(a.rotation)
    .translate(-img.width/2,-img.height/2);
  const point=([u,v])=>{
    const p=matrix.transformPoint({x:u*img.width,y:v*img.height});
    return [p.x,p.y];
  };
  function place(source,size:number,region=[0,0,1,1]){
    const target=new OffscreenCanvas(Math.max(1,Math.round(size*Math.min(1,ratio))),
      Math.max(1,Math.round(size*Math.min(1,1/ratio))));
    const ctx=target.getContext("2d")!;
    ctx.setTransform(new DOMMatrix().scale(target.width,target.height).multiply(matrix));
    const [u,v,rw,rh]=region;
    ctx.drawImage(source,u*img.width,v*img.height,rw*img.width,rh*img.height);
    return ctx;
  }
  function mask(m){
    if(!m)return m;
    if(m.contours)return {...m,contours:m.contours.map(path=>path.map(point))};
    if(!m.alpha)return m;
    const src=new OffscreenCanvas(m.w,m.h);
    const ctx=src.getContext("2d")!;
    const pixels=ctx.createImageData(m.w,m.h);
    for(let i=0;i<m.alpha.length;i++)pixels.data[4*i+3]=m.alpha[i];
    ctx.putImageData(pixels,0,0);
    const out=place(src,Math.max(m.w,m.h),m.region);
    const {width:w,height:h}=out.canvas;
    const data=out.getImageData(0,0,w,h).data;
    const alpha=new Uint8Array(w*h);
    for(let i=0;i<alpha.length;i++)alpha[i]=data[4*i+3];
    return {...m,w,h,alpha,region:undefined,subject:mask(m.subject)};
  }
  function stroke(s){
    const base=bounds(s.frame??a,img);
    const transform=matrix.multiply(base.matrix.inverse()).scale(base.w,base.h);
    const map=([x,y])=>{
      const p=transform.transformPoint({x,y});
      return [p.x,p.y];
    };
    const coords=s.points ? {points:s.points.map(map)} :
      {to:map(s.to),from:s.from && map(s.from),path:s.path?.map(map)};
    return {...s,...coords,frame:{rotation:0,angle:0,x:50,y:50,crop:100,ratio:0},
      radius:s.radius==null?s.radius:s.radius*k*Math.min(base.w,base.h)/Math.min(1,1/ratio)};
  }
  // Focus handles are expressed in the previous crop's viewport.
  const previous=bounds(a,img);
  const focus=matrix.multiply(previous.matrix.inverse()).transformPoint({
    x:(a.lensX??.5)*previous.w,y:(a.lensY??.5)*previous.h
  });
  const normalized=matrix.scale(img.width,img.height);
  const original=normalized.multiply(new DOMMatrix(a.originalPlacement));
  const edits:any={
    aiFlash:null,aiFlashProvider:null,aiLightOnly:false,aiAmount:0,aiLast:0,
    originalPlacement:[original.a,original.b,original.c,original.d,original.e,original.f],
    spots:a.spots?.map(stroke),
    masks:a.masks.map(m=>({...m,ai:mask(m.ai),strokes:m.strokes.map(stroke)})),
    lensDepth:mask(a.lensDepth),lensX:focus.x,lensY:focus.y,
    focusStrokes:a.focusStrokes?.map(stroke),surfaceStrokes:a.surfaceStrokes?.map(stroke),
    warps:a.warps?.map(stroke),hairMask:mask(a.hairMask),
  };
  if(a.skinEdits){
    edits.skinEdits={};
    for(const key of Object.keys(a.skinEdits))
      edits.skinEdits[key]=a.skinEdits[key]?.map(stroke);
  }
  if(a.portrait){
    function face(f){
      return {...f,facePoints:f.facePoints?.map(point),outline:f.outline?.map(point),
        mouth:f.mouth?.map(point),irises:f.irises?.map(point),headMask:mask(f.headMask),
        limbs:f.limbs?.map(pair=>pair?.map(point)??null)};
    }
    const faces=a.portrait.faces?.map(face);
    edits.portrait={...a.portrait,faces,...(faces?.[a.portrait.index]??face(a.portrait))};
  }
  if(a.peopleRemoval?.patch){
    const {patch}=a.peopleRemoval;
    const src=new OffscreenCanvas(patch.width,patch.height);
    src.getContext("2d")!.putImageData(patch,0,0);
    const out=place(src,Math.max(patch.width,patch.height));
    edits.peopleRemoval={...a.peopleRemoval,patch:out.getImageData(0,0,out.canvas.width,out.canvas.height)};
  }
  return edits;
}

// Fade only the perimeter of the placed layer in its local coordinates.
export function softenJoin(ctx:OffscreenCanvasRenderingContext2D,w:number,h:number,fraction:number){
  ctx.save();
  ctx.globalCompositeOperation="destination-out";
  const band=Math.min(w,h)*fraction;
  for(let edge=0;edge<4;edge++){
    const fade=ctx.createLinearGradient(0,0,0,band);
    fade.addColorStop(0,"black");
    fade.addColorStop(1,"transparent");
    ctx.fillStyle=fade;
    ctx.fillRect(-1,-1,w+2,band+1);
    ctx.translate(w,0);
    ctx.rotate(Math.PI/2);
    [w,h]=[h,w];
  }
  ctx.restore();
}
