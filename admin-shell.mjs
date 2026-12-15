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
 replace('hi.createRoot(document.getElementById("root"))', 'const {AdminSidebar,BgmPanel}=createAdminUI(P);hi.createRoot(document.getElementById("root"))');
 source = 'import {createAdminUI} from "/admin-shell.js";\n' + source;
 // A changed recovered bundle must have a new URL to avoid stale immutable caches.
 const name = `index-admin-${createHash('sha256').update(source).digest('hex').slice(0,12)}.js`;
 await fs.writeFile(`${output}/assets/${name}`, source);
 await fs.unlink(file);
 const html = await fs.readFile(`${output}/index.html`, 'utf8');
 await fs.writeFile(`${output}/index.html`, html.replace('index-Bu-G-umx.js', name));
}
