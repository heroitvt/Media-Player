// Components use the existing application's React instance and session.
export function createAdminUI(React) {
 const h = React.createElement;
 const paths = {
  dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  videos:'M4 4h16v16H4z M10 8l6 4-6 4z',
  playlists:'M4 6h12 M4 12h9 M4 18h9 M18 11v10 M15 18l3 3 3-3',
  audio:'M9 18V5l12-2v13 M9 8l12-2 M9 18c0 2-6 3-6 0s6-3 6 0 M21 16c0 2-6 3-6 0s6-3 6 0',
  bgm:'M12 8v4l3 2 M20 12a8 8 0 1 1-8-8 M16 3h5v5 M21 3l-7 7',
  drive:'M4 4h16v16H4z M4 14h16 M7 17h.01 M11 17h.01',
  users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 4a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87',
  external:'M14 3h7v7 M21 3l-11 11 M10 3H3v18h18v-7',
  lock:'M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4',
  logout:'M9 21H3V3h6 M9 12h12 M17 8l4 4-4 4'
 };
 const icon = name => h('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:paths[name]}));
 const groups = [
  ['KHÔNG GIAN LÀM VIỆC',[['dashboard','Tổng quan','dashboard',true]]],
  ['QUẢN LÝ NỘI DUNG',[['videos','Thư viện video','videos'],['playlists','Playlist & Lịch phát','playlists'],['audio','Quảng cáo audio','audio',true],['bgm','Nhạc nền & Lịch phát','bgm',true]]],
  ['HỆ THỐNG',[['drive','Kho lưu trữ','drive'],['users','Tài khoản','users',true]]]
 ];
 function AdminSidebar({open,active,user,isAdmin,onNavigate,onPassword,onLogout}) {
  return h('aside',{id:'admin-navigation',className:`media-sidebar ${open?'is-open':''}`},
   h('div',{className:'sidebar-brand'},h('span',{className:'brand-mark'},icon('audio')),h('div',null,h('strong',null,'Media Player'),h('span',null,'TRUNG TÂM QUẢN TRỊ'))),
   h('nav',{'aria-label':'Quản trị',className:'sidebar-nav'},groups.map(([label,items])=>{
    const visible=items.filter(item=>!item[3]||isAdmin);if(!visible.length)return null;
    return h('section',{className:'sidebar-group',key:label},h('h2',null,label),visible.map(([id,title,glyph])=>h('button',{key:id,type:'button','aria-current':active===id?'page':undefined,className:'sidebar-item',onClick:()=>onNavigate(id)},icon(glyph),h('span',null,title),active===id&&h('span',{className:'nav-indicator','aria-hidden':true}))));
   })),
   h('section',{className:'sidebar-players'},h('h2',null,'MỞ TRÌNH PHÁT'),[
    ['TV Web Player','https://vnvc-player.pages.dev','videos'],['Audio Player','https://vnvc-audio.pages.dev','audio'],['Video theo mã','https://vnvc-video.pages.dev','playlists']
   ].map(([title,url,glyph])=>h('a',{key:url,href:url,target:'_blank',rel:'noreferrer',className:'player-shortcut'},icon(glyph),h('span',null,title),icon('external')))),
   h('footer',{className:'sidebar-footer'},h('div',{className:'sidebar-user'},h('span',{className:'user-avatar'},(user.username||'U').slice(0,1).toUpperCase()),h('div',null,h('strong',null,user.username),h('span',null,isAdmin?'Quản trị viên':'Thành viên'))),h('div',{className:'account-actions'},h('button',{type:'button',onClick:onPassword},icon('lock'),'Đổi mật khẩu'),h('button',{type:'button',onClick:onLogout,className:'logout-action'},icon('logout'),'Đăng xuất'))));
 }
 function BgmPanel({active}) {
  const host=React.useRef(null),[visited,setVisited]=React.useState(active);
  React.useEffect(()=>{if(active)setVisited(true);},[active]);
  React.useEffect(()=>{
   if(!visited)return;
   let cancelled=false,dispose;
   const root=host.current.shadowRoot||host.current.attachShadow({mode:'open'});
   root.innerHTML='<p style="padding:24px;color:#94a3b8" role="status">Đang tải quản lý nhạc nền…</p>';
   Promise.all([fetch('/bgm.html').then(r=>{if(!r.ok)throw Error('Không tải được giao diện nhạc nền.');return r.text();}),import('/bgm-admin.js')]).then(([html,module])=>{
    if(cancelled)return;
    const doc=new DOMParser().parseFromString(html,'text/html');
    const style=document.createElement('link');style.rel='stylesheet';style.href='/bgm-admin.css';
    const container=document.createElement('div');container.className='bgm-embedded';
    container.append(...[...doc.body.children].filter(el=>el.tagName!=='SCRIPT'));
    container.querySelector('header a')?.remove();
    root.replaceChildren(style,container);dispose=module.mountBgm(root);
   }).catch(error=>{if(!cancelled)root.textContent=error.message;});
   return()=>{cancelled=true;dispose?.();};
  },[visited]);
  return h('section',{hidden:!active,'aria-label':'Nhạc nền và lịch phát',className:'bgm-panel'},h('div',{ref:host}));
 }
 function PlaylistVideoTitle({item,onChange}){
  const [editing,setEditing]=React.useState(false),[draft,setDraft]=React.useState('');
  const original=item.originalTitle||item.videoTitle||item.videoId;
  const apply=()=>{const title=draft.trim();if(!title)return;onChange({originalTitle:original,displayTitle:title===original?null:title,videoTitle:title});setEditing(false);};
  return h('div',{className:'playlist-video-name'},
   editing?h('div',{className:'playlist-name-editor'},
    h('label',null,'Tên riêng trong playlist',h('input',{autoFocus:true,value:draft,maxLength:200,onChange:event=>setDraft(event.target.value),onKeyDown:event=>{if(event.key==='Enter'){event.preventDefault();apply();}if(event.key==='Escape')setEditing(false);}})),
    h('div',{className:'playlist-name-actions'},h('button',{type:'button',disabled:!draft.trim(),onClick:apply},'Áp dụng tên'),h('button',{type:'button',onClick:()=>setEditing(false)},'Hủy'))):
   h(React.Fragment,null,h('div',{className:'playlist-display-title'},item.videoTitle||item.videoId),h('div',{className:'playlist-name-actions'},
    h('button',{type:'button',onClick:()=>{setDraft(item.videoTitle||original);setEditing(true);}},'Đổi tên trong playlist'),
    item.displayTitle&&h('button',{type:'button',onClick:()=>onChange({displayTitle:null,videoTitle:original})},'Dùng tên gốc'))),
   h('small',null,editing?'Chỉ đổi tên trong playlist này. Bấm Lưu & xuất bản để áp dụng.':item.displayTitle?'Tên gốc: '+original:'Tên gốc trong thư viện'));
 }
 return {AdminSidebar,BgmPanel,PlaylistVideoTitle};
}
