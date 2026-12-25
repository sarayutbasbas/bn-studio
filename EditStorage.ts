// The editor keeps native rasters. Only the database representation is packed.
// Cached by identity because undo snapshots and slider updates share layers.
const cache = new WeakMap<object, any>();
const types = { Uint8Array, Uint8ClampedArray, Float32Array, Uint16Array, Int32Array };

export async function compactPhoto(blob: Blob) {
  if (blob.size < 512 * 1024 || blob.type === "image/jpeg") return blob;
  try {
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
      const jpeg = await canvas.convertToBlob({type:"image/jpeg",quality:.92});
      return jpeg.size < blob.size ? jpeg : blob;
    } finally { bitmap.close() }
  } catch { return blob }
}

async function pack(value:any) {
  if (value instanceof ArrayBuffer) return value;
  if (value instanceof Blob) {
    return {bnRaster:1, kind:"blob", type:value.type, bytes:await value.arrayBuffer()};
  }
  const pixels=value instanceof ImageData;
  const array=pixels ? value.data : value;
  if (!Object.hasOwn(types,array.constructor.name) || array.byteLength<4096 ||
      typeof CompressionStream==="undefined" || typeof DecompressionStream==="undefined") return value;
  const stream=new Blob([array]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes=await new Response(stream).arrayBuffer();
  if(bytes.byteLength>=array.byteLength)return value;
  return pixels ? {bnRaster:1,kind:"pixels",width:value.width,height:value.height,bytes}
    : {bnRaster:1,kind:array.constructor.name,bytes};
}

async function unpack(value:any) {
  if(value.kind==="blob")return new Blob([value.bytes],{type:value.type});
  const stream=new Blob([value.bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const data=await new Response(stream).arrayBuffer();
  if(value.kind==="pixels")return new ImageData(new Uint8ClampedArray(data),value.width,value.height);
  return new types[value.kind](data);
}

async function transform(row:any, reading:boolean) {
  const seen=new WeakMap();
  // Older records may contain independent copies of the same AI output.
  // Only merge byte-identical buffers, never layers with similar dimensions.
  const buffers=new Map<number,ArrayBuffer[]>();
  function unique(bytes:ArrayBuffer) {
    if(bytes.byteLength<4096)return bytes;
    const list=buffers.get(bytes.byteLength)??[];
    const data=new Uint8Array(bytes);
    for(const other of list){
      if(other===bytes)return bytes;
      const compare=new Uint8Array(other);
      let i=0;
      while(i<data.length && data[i]===compare[i])i++;
      if(i===data.length)return other;
    }
    list.push(bytes);
    buffers.set(bytes.byteLength,list);
    return bytes;
  }
  const jobs:Array<()=>Promise<void>>=[];
  function visit(parent:any,key:string,value:any) {
    if(!value || typeof value!=="object") { parent[key]=value; return }
    const raster=reading ? value.bnRaster===1 :
      value instanceof ArrayBuffer || value instanceof Blob || value instanceof ImageData || ArrayBuffer.isView(value);
    if(raster) {
      jobs.push(async()=>{
        if(seen.has(value)) { parent[key]=seen.get(value);return }
        let result;
        if(reading) {
          result=await unpack(value);
          cache.set(result,value);
        } else {
          result=cache.get(value);
          if(!result) {
            result=await pack(value).catch(()=>value);
            cache.set(value,result);
          }
        }
        if(!reading) {
          if(result instanceof ArrayBuffer)result=unique(result);
          else if(result.bnRaster===1)result={...result,bytes:unique(result.bytes)};
        }
        seen.set(value,result);
        parent[key]=result;
      });
      return;
    }
    if(seen.has(value)){parent[key]=seen.get(value);return}
    if(!Array.isArray(value) && Object.getPrototypeOf(value)!==Object.prototype){parent[key]=value;return}
    const copy=parent[key]=Array.isArray(value)?new Array(value.length):{};
    seen.set(value,copy);
    for(const k of Object.keys(value))visit(copy,k,value[k]);
  }
  const root:any={};
  visit(root,"record",row);
  // Limit peak memory on phones when opening many history layers.
  for(const job of jobs)await job();
  return root.record;
}

export async function packEdit(row:any) {
  const stored=await transform(row,false);
  stored.storageVersion=1;
  return stored;
}
export async function readEdit(row:any) {
  return row?.storageVersion===1 ? transform(row,true) : row;
}
