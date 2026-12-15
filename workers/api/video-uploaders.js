// Enrich only an authenticated, successful video list from the recovered API.
export function withVideoUploaders(base) {
 return {async fetch(request,env,ctx){
  const response=await base.fetch(request,env,ctx);
  if(request.method!=='GET'||new URL(request.url).pathname!=='/api/videos'||response.status!==200)return response;
  const data=await response.json();
  if(!Array.isArray(data.videos))return Response.json(data,{status:response.status,headers:response.headers});
  const ids=[...new Set(data.videos.map(video=>video.id))],names=new Map();
  // Stay under D1's bound-parameter limit, even for a large library.
  for(let offset=0;offset<ids.length;offset+=100){
   const batch=ids.slice(offset,offset+100);
   const {results}=await env.DB.prepare(`SELECT v.id, u.username FROM videos v LEFT JOIN users u ON u.id = v.uploaded_by WHERE v.id IN (${batch.map(()=>'?').join(',')})`).bind(...batch).all();
   for(const row of results)names.set(row.id,row.username??null);
  }
  const headers=new Headers(response.headers);headers.delete('Content-Length');headers.delete('ETag');
  return Response.json({...data,videos:data.videos.map(video=>({...video,uploaded_by_username:names.get(video.id)??null}))},{status:response.status,headers});
 }};
}
