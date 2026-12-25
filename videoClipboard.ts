import {nodes,selectNode,MAX_NODES,type ColorNode} from "./gradeStack";
import type {Grade} from "./videoGrade";

export const videoSections=["โหนดสีทั้งหมด","Color Match","แสง","สี","เอฟเฟกต์","สีขั้นสูงและโทนภาพยนตร์","โปรไฟล์ LUT","ครอปวิดีโอ","คีย์เฟรม","ระดับเสียงและปิดเสียง","เฟดเสียง"];
type Ref={image:string;x:number;y:number;hidden:boolean};
type Clip={list:ColorNode[];index:number;ref?:Ref;options:string[];duration:number;settings:Partial<Grade>};
function category(k:string){
  if(/^(anchor\d+|cm\d+|match\w+)$/.test(k))return "Color Match";
  if(/^(exposure|softLight|contrast|high|shadow|white|black|curves)$/.test(k))return "แสง";
  if(/^(temp|tint|vib|sat|mono|blend|balance|mixer\d+|grade\d+)$/.test(k))return "สี";
  if(/^(pro(?!tect)|film|cine|recover|wheel)/.test(k))return "สีขั้นสูงและโทนภาพยนตร์";
  return "เอฟเฟกต์";
}
export function copyVideo(g:Grade,options:string[],duration:number,reference?:Ref):Clip{
  const {lutName,lutAmount,keys,crop,muted,volume,fadeIn,fadeOut}=g;
  const has=(name:string)=>options.includes(name);
  const list=nodes(g).map(n=>({
    ...n,
    global:Object.fromEntries(Object.entries(n.global).filter(([k])=>k==="nodeOpacity"||has(category(k)))),
    curves:has("แสง")?n.curves:undefined,
    preset:videoSections.slice(0,6).every(has)?n.preset:undefined,
    matchReport:has("Color Match")?n.matchReport:undefined,
  }));
  const settings:Partial<Grade>={};
  if(has("โปรไฟล์ LUT"))Object.assign(settings,{lutName,lutAmount});
  if(has("ครอปวิดีโอ"))settings.crop=crop;
  if(has("คีย์เฟรม"))settings.keys=keys;
  if(has("ระดับเสียงและปิดเสียง"))Object.assign(settings,{volume,muted});
  if(has("เฟดเสียง"))Object.assign(settings,{fadeIn,fadeOut});
  const image=list.find(n=>n.matchReport?.reference)?.matchReport.reference;
  const ref=has("Color Match")?(reference??(image?{image,x:0,y:0,hidden:false}:undefined)):undefined;
  return structuredClone({list,index:g.upstream?.length??0,options,duration,ref,settings});
}
export function pasteVideo(old:Grade,clip:Clip,duration:number,luts:Grade["cube"][]):Grade{
  const {list,index,options,settings:s}=clip;
  const has=(name:string)=>options.includes(name);
  const all=has("โหนดสีทั้งหมด");
  const target=nodes(old),active=old.upstream?.length??0;
  const match=has("Color Match");
  const full=videoSections.slice(1,6).every(has);
  const merge=(from:ColorNode,to:ColorNode={global:{}}):ColorNode=>{
    if(all&&full)return from;
    const global={...to.global};
    const take=(k:string)=>k==="nodeOpacity"?all:has(category(k));
    for(const k of Object.keys(global))if(take(k))delete global[k];
    for(const [k,v] of Object.entries(from.global))if(take(k))global[k]=v;
    return {...(all?from:to),global,curves:has("แสง")?from.curves:to.curves,
      matchReport:match?from.matchReport:to.matchReport,preset:undefined};
  };
  let next={...old};
  if(all){
    const result=list.map((n,i)=>merge(n,target[i]));
    // Keep unselected adjustments from extra destination nodes.
    if(!full)for(const n of target.slice(list.length)){
      const rest=merge({global:{},name:n.name,disabled:n.disabled},n);
      if(rest.curves||Object.keys(rest.global).length)result.push(rest);
    }
    next=selectNode(old,result,index);
  }else if(videoSections.slice(1,6).some(has)){
    if(!match)target[active]=merge(list[index],target[active]);
    else{
      // Never flatten a six-component match into a single component.
      const matches=list.filter(n=>n.global.anchor0!=null);
      const replace=new Set<number>();
      for(let i=0;i<target.length;i++){
        const n=target[i];
        if(i===active||n.global.anchor0!=null){
          const global=Object.fromEntries(Object.entries(n.global).filter(([k])=>category(k)!=="Color Match"));
          if(i!==active&&!n.curves&&!Object.keys(global).some(k=>k!=="nodeOpacity"))replace.add(i);
          target[i]={...n,global,matchReport:undefined,preset:undefined};
        }
      }
      const base=merge(list[index],target[active]);
      if(matches.length>1 || (matches.length && list[index].global.anchor0==null)){
        for(const k of Object.keys(base.global))if(category(k)==="Color Match")delete base.global[k];
        base.matchReport=undefined;
        const extra=matches.map(n=>({...n,preset:undefined,curves:undefined,
          global:Object.fromEntries(Object.entries(n.global).filter(([k])=>category(k)==="Color Match"||k==="nodeOpacity"))}));
        if(target.length-replace.size+extra.length>MAX_NODES)throw Error("จำนวนโหนดเกิน "+MAX_NODES+" โหนด");
        target.push(...extra);
      }
      target[active]=base;
      const filtered=target.filter((_,i)=>!replace.has(i));
      next=selectNode(old,filtered,filtered.indexOf(base));
    }
    if(!match)next=selectNode(old,target,active);
  }
  if(has("โปรไฟล์ LUT")){
    const cube=luts.find(l=>l.name===s.lutName);
    if(s.lutName&&!cube)throw Error("ไม่พบ LUT "+s.lutName+" ในคลัง");
    Object.assign(next,{lutName:s.lutName,lutAmount:s.lutAmount,cube});
  }
  if(has("ครอปวิดีโอ"))next.crop=s.crop;
  if(has("คีย์เฟรม"))next.keys=s.keys?.map(k=>({...k,time:clip.duration>0?k.time*duration/clip.duration:k.time}));
  if(has("ระดับเสียงและปิดเสียง"))Object.assign(next,{volume:s.volume,muted:s.muted});
  if(has("เฟดเสียง"))Object.assign(next,{fadeIn:s.fadeIn,fadeOut:s.fadeOut});
  return next;
}
