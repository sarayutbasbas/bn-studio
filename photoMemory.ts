import {orientation} from "exifr";

const ram=Number((navigator as any).deviceMemory)||0;
const constrained=ram ? ram<=4 : navigator.hardwareConcurrency<=4;
export const cacheMB=constrained?10:ram>=8?24:16;
export const proxyEdge=(pixels:number)=>constrained && pixels>12000000?1536:
  pixels>40000000 && ram<8?1792:2048;

// Read SOF rather than EXIF thumbnail dimensions. Unknown formats use native decode.
async function jpegSize(file:Blob){
  const data=new DataView(await file.slice(0,1024*1024).arrayBuffer());
  if(data.byteLength<4||data.getUint16(0)!==0xffd8)return;
  for(let p=2;p+9<data.byteLength;){
    if(data.getUint8(p++)!==255)return;
    const tag=data.getUint8(p++);
    if(tag===218||tag===217)return;
    const len=data.getUint16(p);
    if(len<2)return;
    if([192,193,194].includes(tag)){
      const w=data.getUint16(p+5),h=data.getUint16(p+3);
      if(w*h<=8000000)return;
      const o=await orientation(file);
      // Let the browser handle EXIF rotations before deciding the displayed axes.
      if(o && o!==1)return;
      return {width:w,height:h};
    }
    p+=len;
  }
}
export async function decodePhoto(file:Blob,mode:string){
  if(file.size>65536 && (!file.type||file.type==="image/jpeg")){
    try{
      const size=await jpegSize(file);
      if(size){
        const {width,height}=size;
        const edge=mode==="thumbnail"?260:proxyEdge(width*height);
        const k=edge/Math.max(width,height);
        const resizeWidth=Math.max(1,Math.round(width*k)),resizeHeight=Math.max(1,Math.round(height*k));
        const img=await createImageBitmap(file,{resizeWidth,resizeHeight,resizeQuality:"high"});
        if(img.width===resizeWidth&&img.height===resizeHeight)return {...size,img};
        return {img,width:img.width,height:img.height};
      }
    }catch{/* Unsupported resize options or metadata. */}
  }
  const img=await createImageBitmap(file);
  return {img,width:img.width,height:img.height};
}
