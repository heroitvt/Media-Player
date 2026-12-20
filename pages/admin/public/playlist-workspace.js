// Reorganize the existing React elements without replacing their event handlers.
export function createPlaylistWorkspace(React) {
  const h=React.createElement, childrenOf=el=>Array.isArray(el?.props?.children)?el.props.children:[el?.props?.children];
  return function PlaylistWorkspace({children,playlist,playlists,onSelect}) {
    const [tab,setTab]=React.useState('content'),[browsing,setBrowsing]=React.useState(!playlist);
    React.useEffect(()=>{setTab('content');setBrowsing(!playlist);},[playlist?.id]);
    const [management,editor]=React.Children.toArray(children);
    const managementParts=childrenOf(management),editorParts=playlist?childrenOf(editor):[];
    const [editorHeading,addVideo,feedback,table]=editorParts;
    const headingParts=childrenOf(editorHeading),buttons=childrenOf(headingParts[1]);
    const names={content:'Nội dung',schedule:'Lịch phát',info:'Thông tin & chia sẻ'};
    return h('section',{className:`playlist-workspace view-${tab}${browsing?' is-browsing':''}`,'aria-label':'Playlist video'},
      h('header',{className:'workspace-heading'},h('div',null,h('span',{className:'workspace-eyebrow'},'VIDEO'),h('h2',null,'Playlist video'),h('p',null,'Soạn nội dung, sắp thứ tự và đặt lịch cho từng video.')),
        playlist&&!browsing&&h('button',{type:'button',className:'workspace-button',onClick:()=>setBrowsing(true)},'← Danh sách playlist')),
      h('div',{hidden:!browsing,className:'playlist-catalog'},
        h('div',{className:'playlist-cards'},playlists.map(item=>h('button',{type:'button',key:item.id,className:'video-playlist-card',onClick:()=>{if(item.id===playlist?.id){setBrowsing(false);setTab('content');}else onSelect(item.id);}},
          h('span',{className:'workspace-badge'},item.is_published?'Đã xuất bản':'Bản nháp'),h('strong',null,item.name),h('span',null,`${item.code?'Mã '+item.code+' · ':''}Phiên bản ${item.current_version}`),h('span',{className:'card-open'},'Mở playlist →')))),
        !playlists.length&&h('p',{className:'workspace-empty'},'Chưa có playlist. Tạo playlist đầu tiên để bắt đầu.')),
      playlist&&h('div',{hidden:browsing,className:'playlist-editor-heading'},headingParts[0],h('div',{className:'playlist-publish'},
          h('details',{className:'version-options'},h('summary',null,'Phiên bản'),buttons[0]),buttons[1])),
      playlist&&h('nav',{hidden:browsing,className:'workspace-tabs','aria-label':'Chi tiết playlist'},Object.entries(names).map(([key,label])=>h('button',{type:'button',key,'aria-current':tab===key?'page':undefined,onClick:()=>setTab(key)},label))),
      // Keep management mounted at a stable position, including its dialogs.
      h('div',{className:`playlist-management ${browsing?'catalog-actions':tab==='info'?'':'management-collapsed'}`},managementParts[2]),
      playlist&&h('div',{hidden:browsing||tab!=='info',className:'playlist-info-note'},'Quản lý tên, mã chia sẻ và quyền truy cập bằng các tùy chọn phía trên. Thay đổi nội dung và lịch được lưu cùng nhau khi xuất bản.'),
      playlist&&h('div',{hidden:browsing||tab==='info',className:'playlist-editor-body'},
          h('p',{className:'workspace-hint'},tab==='schedule'?'Giờ Việt Nam (UTC+7). Mỗi dòng là một mục video trong playlist; thứ tự phát được giữ nguyên.':'Thêm video, chỉnh tên riêng và sắp xếp thứ tự phát.'),
          h('div',{hidden:tab!=='content'},addVideo),feedback,table),
      playlist&&h('p',{hidden:browsing,className:'workspace-hint'},'Lưu & xuất bản áp dụng cả nội dung và lịch phát của playlist này.'));
  };
}
