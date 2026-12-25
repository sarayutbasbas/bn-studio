export const appHeaders={"X-Studio-App":"settings"};
export const providers={
  OpenAI:{endpoint:"/api/edit?provider=openai",dashboard:"https://platform.openai.com/usage"},
};

// Keep small forms on the regular path. Only prod needs segmented uploads.
export async function fetchEdit(url:string, init:RequestInit){
  const form=init.body
  const part=3*1024*1024
  if(location.hostname!=="bn-studio-three.vercel.app" || !(form instanceof FormData) ||
    Array.from(form.values()).reduce((n,v)=>n+(typeof v==="string"?new Blob([v]).size:v.size),0)<4*1024*1024)
    return fetch(url,init)
  const body=await new Response(form).blob()
  if(body.size>3*part)return new Response("ภาพใหญ่เกินไป",{status:413})
  const upload=crypto.randomUUID()
  const headers=new Headers(init.headers)
  headers.set("X-Studio-Upload",upload)
  headers.set("Content-Type",body.type)
  let offset=0
  try{
    for(;offset+part<body.size;offset+=part){
      headers.set("X-Studio-Part",String(offset/part))
      const result=await fetch(url,{...init,headers,body:body.slice(offset,offset+part)})
      if(!result.ok)return result
    }
    headers.set("X-Studio-Part","end"+offset/part)
    return await fetch(url,{...init,headers,body:body.slice(offset)})
  }finally{
    headers.set("X-Studio-Part","clear")
    void fetch(url,{method:"POST",headers}).catch(()=>{})
  }
}
