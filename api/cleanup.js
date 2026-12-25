import { list, del } from "@vercel/blob";
export default async function cleanup(req,res){
  if(!process.env.CRON_SECRET || req.headers.authorization!=="Bearer "+process.env.CRON_SECRET)
    return res.status(403).end();
  let cursor;
  do {
    const page=await list({prefix:"parts/",cursor,limit:500});
    const expired=page.blobs.filter(b=>Date.now()-b.uploadedAt.getTime()>3600000);
    if(expired.length)await del(expired.map(b=>b.url));
    cursor=page.cursor;
  }while(cursor);
  res.status(204).end();
}
