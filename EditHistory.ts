import {payload} from "./PhotoStorage";

export const historySteps = 20;
export const historyMB = 16;

export function appendHistory(past, current) {
  return [...past.slice(1-historySteps),current];
}

// Both stacks point toward the current version at their LAST element.
// Keep a continuous timeline, preferring undo on ties. Count shared data
// once, excluding anything still needed by the current photo.
export function limitHistory(row) {
  if (!row) return row;
  const past=row.past??[], future=row.future??[];
  if(!past.length && !future.length)return row;
  const seen=new WeakSet();
  payload(row.a,seen);
  let left=0,right=0,bytes=0;
  for(let distance=1;distance<=Math.max(past.length,future.length);distance++){
    for(const stack of [past,future]){
      if(stack.length<distance)continue;
      if(left+right>=historySteps || (bytes+=payload(stack.at(-distance),seen)+2)>historyMB*1024**2)
        return {...row,past:past.slice(past.length-left),future:future.slice(future.length-right)};
      if(stack===past)left++;
      else right++;
    }
  }
  return row;
}
