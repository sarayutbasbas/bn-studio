import {readFile,writeFile,rename} from "node:fs/promises";
const usageFile=()=>"/usage/studio.json";
export async function totals(provider="openai"){
  const path=usageFile(provider);
  try{return JSON.parse(await readFile(path,"utf8"))}
  catch(e){
    if(e.code!=="ENOENT")throw e;
    return {since:null,flash:0,edit:0,tokens:0,priced:0,usd:0};
  }
}
// The edit endpoint processes one request at a time. No image or prompt is stored.
export async function record(flash,usage,provider="openai"){
  const path=usageFile(provider);
  const data=await totals(provider);
  data.since??=new Date().toISOString();
  data[flash?"flash":"edit"]++;
  const text=usage?.input_tokens_details?.text_tokens;
  const image=usage?.input_tokens_details?.image_tokens;
  const out=usage?.output_tokens;
  data.tokens+=usage?.total_tokens??((usage?.input_tokens??0)+(out??0));
  // Standard USD per million tokens, before cache discounts, 2026-12-16.
  if(provider==="openai" && [text,image,out].every(Number.isFinite)){
    data.usd+=(text*5+image*8+out*30)/1e6;
    data.priced++;
  }
  await writeFile(path+".tmp",JSON.stringify(data));
  await rename(path+".tmp",path);
}

// Key-specific limits are separate from historical provider totals. Never
// persist the key itself. Mutations run under the edit server's single writer.
import {createHash} from "node:crypto";
export async function keyQuota(provider,key,action="read",now=new Date()){
  const digest=createHash("sha256").update(provider+"\0"+key).digest("hex");
  const path="/usage/limit-"+digest+".json";
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Bangkok"}).format(now);
  const month=day.slice(0,7);
  let state;
  try {state=JSON.parse(await readFile(path,"utf8"))}
  catch(error){
    if(error.code!=="ENOENT")throw error;
    state={daily:5,monthly:30,today:0,thisMonth:0};
  }
  if(state.day!==day)state.today=0;
  if(state.month!==month){
    state.thisMonth=0;
    state.tokens=state.unknown=state.flash=state.edit=0;
  }
  state.tokenLimit??=0;
  state.tokens??=0;
  state.unknown??=0;
  state.flash??=0;
  state.edit??=0;
  state.day=day;
  state.month=month;
  if(action==="reset"){
    // Preserve the configured limits and any active provider cooldown.
    state.today=state.thisMonth=state.tokens=state.unknown=state.flash=state.edit=0;
  }else if(action==="reserve"){
    if(state.rejection?.until>now.getTime())return {blocked:state.rejection};
    if(state.tokenLimit && (state.tokens>=state.tokenLimit || state.unknown))return null;
    if(state.today>=state.daily || state.thisMonth>=state.monthly)return null;
    delete state.rejection;
    state.today++;
    state.thisMonth++;
  }else if(typeof action==="object" && "used" in action){
    if(action.reservation.month===month){
      state[action.flash?"flash":"edit"]++;
      if(Number.isSafeInteger(action.used) && action.used>=0)state.tokens+=action.used;
      else state.unknown++;
    }
  }else if(action.rejected){
    // A response arriving after midnight must not debit the new period.
    if(action.reservation.day===day)state.today=Math.max(0,state.today-1);
    if(action.reservation.month===month)state.thisMonth=Math.max(0,state.thisMonth-1);
    state.rejection=action.rejected;
  }else if(action!=="read"){
    if(![action.daily,action.monthly].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000))
      throw new RangeError("Invalid limit");
    if(action.tokenLimit!==undefined){
      if(!Number.isSafeInteger(action.tokenLimit)||action.tokenLimit<0)throw new RangeError("Invalid token limit");
      state.tokenLimit=action.tokenLimit;
    }
    state.daily=action.daily;
    state.monthly=action.monthly;
  }
  if(action!=="read"){
    await writeFile(path+".tmp",JSON.stringify(state));
    await rename(path+".tmp",path);
  }
  return {...state,id:digest.slice(0,8)};
}
