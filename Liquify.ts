import {bounds} from "./geometry";

// Sample by distance rather than pointer frequency. Each dab is an inverse
// transform, expressed in the crop in which the user painted it.
export function warpBatches(strokes, settings, image) {
  const batches: number[][]=[];
  if(!strokes?.length)return batches;
  const current=bounds(settings,image);
  let batch:number[]=[];
  function stamp(x,y,r,scale,dx,dy){
    if(batch.length===24*8){batches.push(batch);batch=[]}
    batch.push(x/current.w,y/current.h,r/Math.min(current.w,current.h),scale,
      dx/current.w,dy/current.h,0,0);
  }
  for(const stroke of strokes){
    const old=bounds(stroke.frame,image);
    const transform=current.matrix.multiply(old.matrix.inverse());
    const radius=Math.max(1,stroke.radius*Math.min(old.w,old.h)/100);
    const strength=stroke.power/100;
    const push=stroke.warp==="move";
    const amount=(stroke.warp==="shrink"?1:-1)*strength*.38;
    let last;
    for(let i=0;i<stroke.points.length;i++){
      const [u,v]=stroke.points[i];
      const point=transform.transformPoint({x:u*old.w,y:v*old.h});
      if(!last){
        if(!push)stamp(point.x,point.y,radius,amount,0,0);
        last=point;
        continue;
      }
      const dx=point.x-last.x,dy=point.y-last.y;
      const length=Math.hypot(dx,dy);
      const step=radius*(push ? .26 : .55);
      if(length<step && (!push || i<stroke.points.length-1))continue;
      if(length<.01)continue;
      const n=Math.ceil(length/step);
      for(let k=1;k<=n;k++){
        const t=k/n;
        stamp(last.x+dx*t,last.y+dy*t,radius,push?0:amount*length/(n*step),
          push?dx*strength/n:0,push?dy*strength/n:0);
      }
      last=point;
    }
  }
  if(batch.length)batches.push(batch);
  return batches;
}
