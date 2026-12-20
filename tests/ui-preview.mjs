// Isolated UI preview. Serves the actual build with in-memory sample data only.
// No upstream requests, credentials, D1 or R2 access.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import defaults from '../workers/audio/bgm/defaults.js';
import {selectPlaylist} from '../pages/audio/public/bgm-schedule.js';
const root=path.resolve(fileURLToPath(new URL('../pages/admin/dist/',import.meta.url)));
const port=Number(process.env.UI_PREVIEW_PORT||5190),origin=`http://localhost:${port}`;
const user={id:'preview-admin',username:'ui-preview',role:'ADMIN'};
let config={fallbackId:'everyday',playlists:[
  {id:'everyday',name:'Nhạc thường ngày',enabled:true,priority:0,schedule:null,tracks:structuredClone(defaults)},
  {id:'christmas',name:'Giáng sinh',enabled:true,priority:10,schedule:{startsAt:'2026-12-19T00:00:00+07:00',endsAt:'2026-12-26T00:00:00+07:00'},tracks:structuredClone(defaults.slice(0,8))},
  {id:'newyear',name:'Chào năm mới',enabled:false,priority:20,schedule:{startsAt:'2026-12-28T00:00:00+07:00',endsAt:'2027-01-03T00:00:00+07:00'},tracks:structuredClone(defaults.slice(8,13))}
]},version=1;
const videos=Array.from({length:6},(_,index)=>({id:'v'+index,title:['Giới thiệu trung tâm tiêm chủng.mp4','Thông tin vắc xin cúm.mp4','Chăm sóc sức khỏe mỗi ngày.mp4'][index%3],r2_key:`videos/preview-${index}.mp4`,checksum:'preview-checksum-'+index,size_bytes:45*1024**2,uploaded_by:user.id,uploaded_by_username:user.username,current_version:'v1',created_at:'2026-12-15T03:00:00Z'}));
let playlists=[{id:'p1',name:'Playlist trung tâm A',code:'DEMO',current_version:3,is_published:true},{id:'p2',name:'Playlist sảnh chờ',code:null,current_version:1,is_published:false}];
const items=new Map(playlists.map(p=>[p.id,videos.map((video,index)=>({video_id:video.id,video_title:video.title,original_video_title:video.title,video_version:'v1',enabled:true,starts_at:index?'2026-11-01T01:00:00Z':null,expires_at:index>2?'2026-12-01T01:00:00Z':null,expiry_policy:'IMMEDIATE'}))]));
const files=[{key:'preview.mp3',src:'/media/preview.mp3',title:'Thông báo hoạt động trung tâm',size:1200000,uploadedAt:'2026-12-15T03:00:00Z'}];
let ads=[{id:'ad-1',title:files[0].title,artist:'VNVC',src:files[0].src,enabled:true}];
const writes=[];
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,origin),p=url.pathname.replace(/^\/preview-(?:api|audio)/,'');
  if(url.pathname==='/favicon.ico'){res.writeHead(204).end();return;}
  if(url.pathname==='/__preview/state')return json(res,{config,writes,playlists,items:Object.fromEntries(items)});
  if(p.startsWith('/api/')) {
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const text=Buffer.concat(chunks).toString(),body=text?JSON.parse(text):undefined;
   if(req.method!=='GET')writes.push({method:req.method,path:p,body});
   if(p==='/api/auth/me')return json(res,{user});
   if(p==='/api/stats/dashboard')return json(res,{totalVideos:videos.length,totalPlaylists:playlists.length,totalBytes:videos.reduce((sum,v)=>sum+v.size_bytes,0)});
   if(p==='/api/videos')return json(res,{videos});
   if(p==='/api/playlists'&&req.method==='GET')return json(res,{playlists});
   if(p==='/api/storage')return json(res,{usedBytes:280000000,remainingBytes:10000000000,referenceBytes:10737418240,videoBytes:278800000,audioBytes:1200000});
   if(p==='/api/users')return json(res,{users:[user,{id:'member',username:'thanhvien',role:'USER',disabled:false},{id:'disabled',username:'tamkhoa',role:'USER',disabled:true}]});
   if(p==='/api/admin/library')return json(res,{files,cursor:null});
   if(p==='/api/admin/ads'){if(req.method==='PUT')ads=body.ads;return json(res,{ads,version:'"preview-ads"'});}
   if(p==='/api/admin/bgm/library')return json(res,{defaults,files:[],cursor:null});
   if(p==='/api/admin/bgm'||p==='/api/bgm'){
    if(req.method==='PUT'){if(req.headers['if-match']!==`"preview-${version}"`)return json(res,{error:'Bản mẫu đã thay đổi. Hãy tải lại.'},409);config=body;version++;}
    return json(res,{config,version:`"preview-${version}"`,active:selectPlaylist(config)});
   }
   const match=p.match(/^\/api\/playlists\/([^/]+)(?:\/(items|publish|grants))?$/);
   if(match){const [,id,action]=match;let playlist=playlists.find(p=>p.id===id);if(!playlist)return json(res,{error:'Không có playlist'},404);
    if(action==='items'&&req.method==='PUT')items.set(id,body.items.map(item=>({video_id:item.videoId,video_title:item.displayTitle||videos.find(v=>v.id===item.videoId)?.title,original_video_title:videos.find(v=>v.id===item.videoId)?.title,display_title:item.displayTitle,video_version:item.videoVersion,enabled:item.enabled,starts_at:item.startsAt,expires_at:item.expiresAt,expiry_policy:item.expiryPolicy})));
    if(action==='publish'&&req.method==='POST'){playlist.current_version++;playlist.is_published=true;}
    if(action==='grants')return json(res,{userIds:['member']});
    return json(res,{playlist,items:items.get(id)});
   }
   return json(res,{error:'Tác vụ này chưa có trong dữ liệu mẫu.'},400);
  }
  if(p.startsWith('/media/')||p.startsWith('/bgm-media/')){res.writeHead(404).end();return;}
  const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
  let content=await fs.readFile(file);const ext=path.extname(file);
  if(['.html','.js','.css'].includes(ext)){
   let text=content.toString('utf8').replaceAll('https://lg-video-signage-api.heroit8x.workers.dev',origin+'/preview-api').replaceAll('https://vnvc-audio.pages.dev',origin+'/preview-audio');
   if(ext==='.html'&&path.basename(file)==='index.html')text=text.replace('<div id="root">','<script>localStorage.setItem("lg_admin_jwt","ui-preview");</script><div style="background:#193b4d;color:#bde9ff;padding:5px 16px;font:12px system-ui">BẢN XEM THỬ UI · Dữ liệu mẫu · Không kết nối production</div><div id="root">');
   content=Buffer.from(text);
  }
  res.writeHead(200,{'Content-Type':{'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'}[ext]||'application/octet-stream','Cache-Control':'no-store','Content-Security-Policy':"connect-src 'self'; media-src 'self' blob:; object-src 'none'"});res.end(content);
 }catch(error){json(res,{error:error.message},500);}
});
server.listen(port,'127.0.0.1',()=>console.log(`UI preview: ${origin}/#bgm/playlists (sample data only)`));
