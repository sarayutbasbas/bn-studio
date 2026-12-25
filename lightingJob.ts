// Only transfer a temporary bitmap. The editor still owns the display proxy.
export async function lightingJob(image:ImageBitmap,kind:string,args:object,
    signal:AbortSignal,fallback:()=>any):Promise<any>{
  signal.throwIfAborted();
  let worker:Worker|undefined,copy:ImageBitmap|undefined;
  try{
    worker=new Worker(new URL("./lighting.worker.ts",import.meta.url),{type:"module"});
    copy=await createImageBitmap(image);
    signal.throwIfAborted();
    return await new Promise((resolve,reject)=>{
      const abort=()=>reject(signal.reason);
      signal.addEventListener("abort",abort,{once:true});
      const finish=()=>signal.removeEventListener("abort",abort);
      worker.onmessage=({data})=>{
        finish();
        data.error?reject(Error(data.error)):resolve(data);
      };
      worker.onerror=worker.onmessageerror=()=>{finish();reject(Error("Lighting worker"))};
      try{worker.postMessage({kind,args,image:copy},[copy]);}
      catch(e){finish();reject(e)}
    });
  }catch{
    signal.throwIfAborted();
    return fallback();
  }finally{
    copy?.close();
    worker?.terminate();
  }
}
