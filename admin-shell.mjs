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
 replace('Ee=()=>({Authorization:`Bearer ${e}`});P.useEffect', 'Ee=()=>({Authorization:`Bearer ${e}`});P.useEffect(()=>{if(s&&location.hash==="#bgm")i("bgm")},[s]);P.useEffect');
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
 replace('hi.createRoot(document.getElementById("root"))', 'const {AdminSidebar,BgmPanel,PlaylistVideoTitle}=createAdminUI(P);hi.createRoot(document.getElementById("root"))');
 source = 'import {createAdminUI} from "/admin-shell.js";\nimport {saveVideoPlaylist} from "/playlist-save.js";\n' + source;
 // A changed recovered bundle must have a new URL to avoid stale immutable caches.
 const name = `index-admin-${createHash('sha256').update(source).digest('hex').slice(0,12)}.js`;
 await fs.writeFile(`${output}/assets/${name}`, source);
 await fs.unlink(file);
 const html = await fs.readFile(`${output}/index.html`, 'utf8');
 await fs.writeFile(`${output}/index.html`, html.replace('index-Bu-G-umx.js', name));
}
