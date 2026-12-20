// Layout adapters retain the original children, permissions and callbacks.
export function createContentWorkspaces(React) {
  const h=React.createElement;
  const parts=element=>Array.isArray(element?.props?.children)?element.props.children:[element?.props?.children];
  function TechnicalValue({value}) {
    return h('details',{className:'technical-value'},h('summary',null,'Chi tiết'),h('code',null,value||'Không có thông tin'));
  }
  function PlaybackAction({children}) {
    return h('details',{className:'playback-action'},h('summary',null,'Điều khiển TV'),children);
  }
  function AudioAdRow({children}) {
    const [heading,metadata,audio,actions]=children;
    return h('article',{className:'audio-ad-row'},heading,metadata,
      h('div',{className:'audio-ad-tools'},h('details',{className:'audio-preview'},h('summary',null,'▷ Nghe thử'),audio),actions));
  }
  function AccountRow({children}) {
    const [identity,actions]=children;
    return h('div',{className:'account-row'},identity,actions&&h('details',null,h('summary',null,'Quản lý tài khoản'),actions));
  }
  function VideoLibrary({children}) {
    const [heading,storage,...rest]=children;
    return h('section',{className:'media-videos space-y-6'},heading,...rest,
      h('details',{className:'storage-disclosure'},h('summary',null,'Xem dung lượng lưu trữ'),storage));
  }
  function StorageWorkspace({children}) {
    const [,body]=children,[storage,reference,files]=parts(body);
    return h('section',{className:'media-storage space-y-6'},h('header',{className:'workspace-heading'},h('div',null,h('span',{className:'workspace-eyebrow'},'HỆ THỐNG'),h('h2',null,'Kho lưu trữ'),h('p',null,'Dung lượng video và quảng cáo audio đã ghi nhận.'))),
      storage,files,h('details',{className:'storage-disclosure'},h('summary',null,'Thông tin tham chiếu về hạn mức'),h('p',{className:'workspace-hint'},'Thông tin cấu hình tham chiếu, không phải số liệu sử dụng theo thời gian thực.'),reference));
  }
  return {TechnicalValue,PlaybackAction,AudioAdRow,AccountRow,VideoLibrary,StorageWorkspace};
}
