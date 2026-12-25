// Time submitted passes asynchronously. Never force the driver to finish a frame.
export function photoMeter(gl:WebGL2RenderingContext){
  let ext:any, pending:WebGLQuery[]=[],timer=0, last=-Infinity;
  const recent=new Map<string,string>();
  function clear(){
    clearTimeout(timer);
    for(const q of pending)gl.deleteQuery(q);
    pending=[];
  }
  function sample(out:HTMLElement){
    const start=performance.now();
    if(pending.length||start-last<160)return;
    last=start;
    const effect=out.dataset.effect;
    if(ext===undefined)ext=gl.getExtension("EXT_disjoint_timer_query_webgl2");
    const rows:{name:string,cpu:number,q:WebGLQuery|null}[]=[];
    return {
      begin(name:string){
        const q=ext?gl.createQuery():null;
        if(q){pending.push(q);gl.beginQuery(ext.TIME_ELAPSED_EXT,q)}
        const row={name,cpu:performance.now(),q};
        rows.push(row);
        return ()=>{
          row.cpu=performance.now()-row.cpu;
          if(q)gl.endQuery(ext.TIME_ELAPSED_EXT);
        };
      },
      finish(w:number,h:number){
        const total=performance.now()-start;
        function poll(){
          if(!out.isConnected||gl.isContextLost())return clear();
          if(pending.length && !gl.getQueryParameter(pending[pending.length-1],gl.QUERY_RESULT_AVAILABLE)
            && performance.now()-start<1200){timer=window.setTimeout(poll,32);return}
          const gpu=pending.length===rows.length && pending.length>0 &&
            !gl.getParameter(ext.GPU_DISJOINT_EXT) && pending.every(q=>gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE));
          const times=rows.map(r=>gpu&&r.q?gl.getQueryParameter(r.q,gl.QUERY_RESULT)/1e6:r.cpu);
          if(effect){
            recent.delete(effect);
            recent.set(effect,effect+" · "+(gpu?"GPU ":"CPU ")+times.reduce((a,b)=>a+b,0).toFixed(2)+" ms");
            if(recent.size>4)recent.delete(recent.keys().next().value);
          }
          out.textContent=[w+" × "+h+" · CPU "+total.toFixed(2)+" ms",gpu?"GPU · ms":"GPU ไม่มีตัวจับเวลา · CPU ส่งงาน (ms)",
            ...rows.map((r,i)=>r.name+"  "+times[i].toFixed(2)),
            ...(recent.size?["เวลาเรนเดอร์ขณะปรับ",...Array.from(recent.values()).reverse()]:[])].join("\n");
          clear();
        }
        timer=window.setTimeout(poll,32);
      }
    };
  }
  return {sample,clear};
}
