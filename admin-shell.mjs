// Adapt the recovered React shell at build time, with checked anchors.
// Keep the recovered bundle intact; UI customizations live in readable modules.
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
export async function buildAdminShell(output) {
 const file = `${output}/assets/index-Bu-G-umx.js`;
 let source = await fs.readFile(file, 'utf8');
 const replace = (before, after) => {
  if (source.split(before).length !== 2) throw Error('Recovered admin anchor changed: ' + before.slice(0, 70));
  source = source.replace(before, after);
 };
 const start = source.indexOf('a.jsxs("aside",{id:"admin-navigation"');
 const end = source.indexOf(',co&&a.jsx(em,', start);
 if (start < 0 || end < start) throw Error('Admin navigation anchors missing');
 source = source.slice(0,start) + 'a.jsx(AdminSidebar,{open:o,active:l,user:n,isAdmin:s,onNavigate:v=>{i(v),history.replaceState(null,"",v==="bgm"?"#bgm":location.pathname+location.search),o&&window.scrollTo(0,0),u(!1)},onPassword:()=>{b({error:"",success:""}),u(!1),f(!0)},onLogout:()=>{u(!1),is()}})' + source.slice(end);
 replace('{id:"audio",label:"Audio & Quảng cáo",adminOnly:!0}', '{id:"audio",label:"Quảng cáo audio",adminOnly:!0},{id:"bgm",label:"Nhạc nền & Lịch phát",adminOnly:!0}');
 replace('Ee=()=>({Authorization:`Bearer ${e}`});P.useEffect', 'Ee=()=>({Authorization:`Bearer ${e}`});P.useEffect(()=>{const go=()=>{if(s&&/^#bgm(?:\\/|$)/.test(location.hash))i("bgm")};go();window.addEventListener("hashchange",go);return()=>window.removeEventListener("hashchange",go)},[s]);P.useEffect');
 replace('s&&l==="users"&&a.jsx(rm,{token:e})', 's&&a.jsx(BgmPanel,{active:l==="bgm"}),s&&l==="users"&&a.jsx(rm,{token:e})');
 replace('children:[a.jsx("div",{children:v.title}),(s||v.uploaded_by===n.id)', 'children:[a.jsx("div",{children:v.title}),a.jsxs("p",{className:"video-uploader",children:["Người tải lên: ",a.jsx("span",{children:v.uploaded_by_username||"Không xác định"})]}),(s||v.uploaded_by===n.id)');
 for(const variable of ['v','x'])replace(`(s||${variable}.uploaded_by===n.id)&&a.jsx("button",{type:"button",onClick:()=>ls({id:${variable}.id,title:${variable}.title}),className:"file-action text-xs text-sky-400 hover:text-sky-300",children:"Đổi tên"})`,'null');
 replace('videoTitle:Q.video_title,videoVersion:', 'videoTitle:Q.video_title,originalTitle:Q.original_video_title||Q.video_title,displayTitle:Q.display_title||null,videoVersion:');
 replace('a.jsx("div",{className:"font-semibold text-sm text-slate-100 [overflow-wrap:anywhere]",children:v.videoTitle||v.videoId})','a.jsx(PlaylistVideoTitle,{item:v,onChange:patch=>Ae(items=>items.map((item,index)=>index===x?{...item,...patch}:item))})');
 const renameStart=source.indexOf('co&&a.jsx(em,');
 const renameEnd=source.indexOf(',K&&a.jsx(',renameStart);
 if(renameStart<0||renameEnd<renameStart)throw Error('Missing legacy rename dialog anchor');
 source=source.slice(0,renameStart)+source.slice(renameEnd+1);
 const saveStart=source.indexOf('async function _f(){');
 const saveEnd=source.indexOf('async function Nf(){',saveStart);
 if(saveStart<0||saveEnd<saveStart)throw Error('Missing playlist save function');
 source=source.slice(0,saveStart)+'async function _f(){if(!B)return;try{await saveVideoPlaylist(ke,e,B.id,re);alert("Đã lưu và xuất bản Playlist thành công!");await as(B.id);await bn()}catch(error){alert(error.message||"Không lưu được playlist")}}'+source.slice(saveEnd);
 replace('l==="playlists"&&a.jsxs("div",{className:"space-y-6",children:', 'l==="playlists"&&a.jsxs(PlaylistWorkspace,{playlist:B,playlists:U,onSelect:as,children:');
 replace('l==="videos"&&a.jsxs("div",{className:"space-y-6",children:', 'l==="videos"&&a.jsxs(VideoLibrary,{children:');
 replace(',s&&l==="drive"&&a.jsxs("div",{className:"space-y-6",children:', ',s&&l==="drive"&&a.jsxs(StorageWorkspace,{children:');
 replace('hidden:l!=="audio",children:a.jsx(vm,', 'hidden:l!=="audio",className:"media-audio",children:a.jsx(vm,');
 replace('a.jsxs("div",{className:"rounded-lg border border-slate-700 p-3 sm:p-4 space-y-3",children:', 'a.jsxs(AudioAdRow,{children:');
 replace('className:"rounded-xl border border-sky-800 bg-sky-950/40 p-3 sm:p-5 flex flex-wrap items-center justify-between gap-4"', 'className:"audio-player-shortcut rounded-xl border border-sky-800 bg-sky-950/40 p-3 sm:p-5 flex flex-wrap items-center justify-between gap-4"');
 replace('a.jsxs("div",{className:"flex flex-wrap gap-4 items-center justify-between rounded-xl border border-slate-700 bg-slate-900 p-4",children:', 'a.jsxs(AccountRow,{children:');
 replace('a.jsxs("button",{type:"button",disabled:!B.is_published||mt,onClick:()=>kf(x),', 'a.jsx(PlaybackAction,{children:a.jsxs("button",{type:"button",disabled:!B.is_published||mt,onClick:()=>kf(x),');
 replace('a.jsx("span",{children:"Phát ngay"})]}),a.jsxs("button",{type:"button",onClick:()=>Al(x),', 'a.jsx("span",{children:"Phát ngay"})]})}),a.jsxs("button",{type:"button",onClick:()=>Al(x),');
 replace('className:v.enabled?"text-emerald-400":"text-slate-500",children:v.enabled?Q?', 'className:!v.enabled?"text-slate-500":Q?"text-slate-400":He?"text-amber-300":"text-emerald-400",children:v.enabled?Q?');
 replace('a.jsx("span",{"aria-hidden":"true",className:"mobile-cell-label",children:"Checksum"}),(x=v.checksum)==null?void 0:x.slice(0,16),"..."', 'a.jsx("span",{"aria-hidden":"true",className:"mobile-cell-label",children:"Thông tin"}),a.jsx(TechnicalValue,{value:v.checksum})');
 for(const [before,after] of [['x.r2_key','x.r2_key'],['x.key','x.key']])replace(`a.jsx("span",{"aria-hidden":"true",className:"mobile-cell-label",children:"R2 Key"}),${before}`,`a.jsx("span",{"aria-hidden":"true",className:"mobile-cell-label",children:"Thông tin"}),a.jsx(TechnicalValue,{value:${after}})`);
 replace('a.jsxs("a",{href:St,target:"_blank",rel:"noreferrer",className:"bg-slate-900 border border-slate-800 hover:border-sky-700 p-3 sm:p-5 rounded-xl",children:', 'a.jsxs("button",{type:"button",onClick:()=>{i("bgm");history.replaceState(null,"","#bgm/playlists");window.dispatchEvent(new CustomEvent("media:bgm-view",{detail:"playlists"}))},className:"bg-slate-900 border border-slate-800 hover:border-sky-700 p-3 sm:p-5 rounded-xl text-left",children:');
 replace('children:[Wu.count," bài"]', 'children:"Quản lý"');
 replace('children:[Cs(Wu.bytes)," trên Cloudflare Pages"]', 'children:"Playlist, lịch phát và thư viện nhạc"');
 replace('className:"flex flex-wrap items-center gap-x-3 text-sm",children:[a.jsxs("span",{className:"font-mono text-lg text-sky-300"', 'className:"playlist-share-tools flex flex-wrap items-center gap-x-3 text-sm",children:[a.jsxs("span",{className:"font-mono text-lg text-sky-300"');
 replace('{id:"drive",label:"Dung lượng R2"}', '{id:"drive",label:"Kho lưu trữ"}');
 const labels = {
  'Thư viện Video (Cloudflare R2)':'Thư viện video',
  'Thư viện Video':'Thư viện video',
  '+ Upload Video MP4':'+ Tải video lên',
  'Audio & Quảng cáo':'Quảng cáo audio',
  'Nhạc nền và quảng cáo tự động · Chu kỳ mặc định 60 phút':'Quảng cáo phát tự động · Chu kỳ mặc định 60 phút',
  'Tài khoản User':'Tài khoản',
  '+ Tạo user':'+ Tạo tài khoản',
  'Admin · Toàn quyền':'Quản trị viên · Toàn quyền',
  'User · Đã khóa':'Thành viên · Đã khóa',
  'User · Đang hoạt động':'Thành viên · Đang hoạt động',
  'User quản lý playlist do mình tạo hoặc được gán. Chọn playlist và bấm Phân quyền để gán cho user.':'Thành viên quản lý playlist do mình tạo hoặc được gán. Mở Thông tin & chia sẻ của playlist để phân quyền.',
  'Checksum (SHA-256)':'Thông tin',
  'Đường dẫn R2 Key':'Thông tin file',
  'Đang phát':'Trong hiệu lực',
  'Rollback phiên bản':'Khôi phục phiên bản',
  'Chờ phát':'Chưa đến lịch',
  'Nhạc nền & Lịch phát':'Nhạc nền',
  'Playlist & Lịch phát':'Playlist video'
 };
 for(const [before,after] of Object.entries(labels)) {
  const quoted=JSON.stringify(before);
  if(!source.includes(quoted))throw Error('Missing UI label: '+before);
  source=source.replaceAll(quoted,JSON.stringify(after));
 }
 replace('hi.createRoot(document.getElementById("root"))', 'const {AdminSidebar,BgmPanel,PlaylistVideoTitle,PlaylistWorkspace,TechnicalValue,PlaybackAction,AudioAdRow,AccountRow,VideoLibrary,StorageWorkspace}=createAdminUI(P);hi.createRoot(document.getElementById("root"))');
 source = 'import {createAdminUI} from "/admin-shell.js";\nimport {saveVideoPlaylist} from "/playlist-save.js";\n' + source;
 // A changed recovered bundle must have a new URL to avoid stale immutable caches.
 const name = `index-admin-${createHash('sha256').update(source).digest('hex').slice(0,12)}.js`;
 await fs.writeFile(`${output}/assets/${name}`, source);
 await fs.unlink(file);
 const html = await fs.readFile(`${output}/index.html`, 'utf8');
 await fs.writeFile(`${output}/index.html`, html.replace('index-Bu-G-umx.js', name));
}
