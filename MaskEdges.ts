// Refine only the uncertain band of a segmentation at inference resolution.
// Confident pixels anchor both sides. Never grow a silhouette into flat color.
export function refineEdges(alpha: ArrayLike<number>, rgba: Uint8ClampedArray, w:number, h:number) {
  const out = new Uint8ClampedArray(alpha);
  const radius = Math.max(2, Math.min(6, Math.round(Math.min(w,h)*.008)));
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i=y*w+x, a=alpha[i];
    if(a<=3 || a>=252) continue;
    const p=i*4;
    let lo=a, hi=a, sum=0, weights=0, edge=0;
    for(let r=1;r<=radius;r+=Math.max(1,Math.floor(radius/2))){
      for(let dy=-r;dy<=r;dy+=r) for(let dx=-r;dx<=r;dx+=r){
        if((!dx && !dy)||x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue;
        const j=i+dy*w+dx, q=j*4, b=alpha[j];
        if(!rgba[q+3])continue;
        const dr=rgba[p]-rgba[q], dg=rgba[p+1]-rgba[q+1], db=rgba[p+2]-rgba[q+2];
        const d=(dr*dr+2*dg*dg+db*db)/3600;
        const affinity=1/(1+d);
        const confidence=(b-127.5)/127.5;
        const weight=affinity*affinity*(.16+confidence*confidence)/(1+r*.25);
        lo=Math.min(lo,b);hi=Math.max(hi,b);
        edge=Math.max(edge,(1-affinity)*Math.abs(a-b)/128);
        weights+=weight;
        sum+=weight*b;
      }
    }
    if(hi-lo<40 || weights<.1)continue;
    const blend=.88*Math.min(1,edge)*Math.min(1,weights/2);
    out[i]=a+blend*(sum/weights-a);
  }
  return out;
}
