import * as fs from 'node:fs/promises'
const cloud = process.env.VERCEL === '1'
const name = path => path.slice(1)
export async function readFile(path,encoding){
  if(!cloud) return fs.readFile(path,encoding)
  const {get}=await import('@vercel/blob')
  const result=await get(name(path),{access:'private',useCache:false})
  if(!result) throw Object.assign(new Error('Missing record'),{code:'ENOENT'})
  const data=Buffer.from(await new Response(result.stream).arrayBuffer())
  return encoding ? data.toString(encoding) : data
}
export async function save(path,data){
  if(!cloud){
    await fs.writeFile(path+'.tmp',data,{mode:0o600})
    return fs.rename(path+'.tmp',path)
  }
  const {put}=await import('@vercel/blob')
  await put(name(path),data,{access:'private',allowOverwrite:true,addRandomSuffix:false})
}
export async function rm(path,options){
  if(!cloud)return fs.rm(path,options)
  const {del}=await import('@vercel/blob')
  await del(name(path))
}
