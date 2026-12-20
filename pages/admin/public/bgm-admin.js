import {uploadAudio} from './audio-upload.js';
import {createBgmViews} from './bgm-views.js';
export function mountBgm(root = document) {
const audioApi = 'https://vnvc-audio.pages.dev';
const authApi = 'https://lg-video-signage-api.heroit8x.workers.dev';
const token = localStorage.getItem('lg_admin_jwt');
const $ = id => root.querySelector('#' + id);
let config, version, selectedId, library = [], dirty = false, busy = false, pendingPlaylistFileDeletes = [];
let savedConfig;
let uploadController;
let views;
const selected = () => config?.playlists.find(playlist => playlist.id === selectedId);
function status(text, error = false) { $('status').textContent = text; $('status').dataset.error = String(error); }
function updateSaveState() { const text=dirty?'Có thay đổi chưa lưu trong Nhạc nền':'Toàn bộ cấu hình nhạc nền đã được lưu'; if($('save-state').textContent!==text)$('save-state').textContent=text; }
function markDirty() { dirty = true; $('publish').disabled = busy; updateSaveState(); views?.refresh(); }
function setBusy(value) { busy = value; $('workspace').inert = value; $('publish').disabled = value || !dirty; $('reload').disabled = value; $('upload').disabled = value; $('add-playlist').disabled = value; if(config){updateSaveState();views?.refresh();} }
function node(tag, text, className) { const item = document.createElement(tag); if (text !== undefined) item.textContent = text; if (className) item.className = className; return item; }
function button(text, action) { const element = node('button', text); element.type = 'button'; element.addEventListener('click', action); return element; }
async function api(path, options = {}) {
  const response = await fetch(audioApi + path, { ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers } });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || `Yêu cầu thất bại (${response.status})`);
  return data;
}
const localTime = value => value ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 16) : '';
const utcTime = value => value ? new Date(value + '+07:00').toISOString() : '';
function renderPlaylists() {
  views?.refresh();
}
function renderTracks() {
  const playlist = selected();
  $('track-count').textContent = `(${playlist.tracks.length} bài)`;
  $('empty-tracks').hidden = playlist.tracks.length !== 0;
  $('tracks').replaceChildren(...playlist.tracks.map((track, index) => {
    const row = node('tr'), enabledCell = node('td'), nameCell = node('td'), orderCell = node('td'), removeCell = node('td');
    const enabled = node('input'); enabled.type = 'checkbox'; enabled.checked = track.enabled; enabled.setAttribute('aria-label', 'Bật ' + track.title); enabled.onchange = () => { track.enabled = enabled.checked; markDirty(); }; enabledCell.append(enabled);
    const display = node('div', undefined, 'track-display'), titleText = node('strong',track.title), artistText = node('span',track.artist,'muted'); display.append(titleText,artistText);
    const fields = node('div',undefined,'track-fields'); fields.hidden = true;
    const title = node('input'); title.type = 'text'; title.value = track.title; title.maxLength = 200; title.setAttribute('aria-label', 'Tên bài ' + (index + 1)); title.oninput = () => { track.title = title.value; titleText.textContent=track.title;markDirty(); };
    const artist = node('input'); artist.type = 'text'; artist.value = track.artist; artist.maxLength = 200; artist.setAttribute('aria-label', 'Nghệ sĩ bài ' + (index + 1)); artist.oninput = () => { track.artist = artist.value; artistText.textContent=track.artist;markDirty(); };
    const edit=button('Sửa',()=>{fields.hidden=!fields.hidden;display.hidden=!fields.hidden;edit.textContent=fields.hidden?'Sửa':'Xong';if(!fields.hidden)title.focus();}); edit.setAttribute('aria-label','Sửa thông tin bài '+(index+1));fields.append(title,artist); nameCell.className = 'track-title'; nameCell.append(display,fields,edit);
    for (const [label, offset] of [['↑', -1], ['↓', 1]]) { const move = button(label, () => { const other = index + offset; [playlist.tracks[index], playlist.tracks[other]] = [playlist.tracks[other], playlist.tracks[index]]; markDirty(); renderTracks(); }); move.disabled = index + offset < 0 || index + offset >= playlist.tracks.length; move.setAttribute('aria-label', `${label === '↑' ? 'Đưa lên' : 'Đưa xuống'} bài ${index + 1}`); orderCell.append(move); }
    removeCell.append(button('Gỡ', () => { playlist.tracks.splice(index, 1); markDirty(); renderTracks(); renderLibrary(); }));
    row.append(enabledCell, nameCell, orderCell, removeCell); return row;
  }));
}
function renderLibrary() {
  const query = $('search').value.toLocaleLowerCase('vi');
  const playlist = selected();
  const usageMap = source => {
    const map=new Map();
    for(const list of source?.playlists||[])for(const src of new Set(list.tracks.map(track=>track.src))){
      if(!map.has(src))map.set(src,[]);
      map.get(src).push({id:list.id,name:list.name});
    }
    return map;
  };
  const draftUsage=usageMap(config),savedUsage=usageMap(savedConfig);
  const source = $('library-source').value;
  const filtered = library.filter(track => (track.title + ' ' + track.artist).toLocaleLowerCase('vi').includes(query) && (source==='all'||track.src.startsWith('/bgm-media/')===(source==='uploaded')));
  $('library-count').textContent = `${filtered.length} / ${library.length} bài nhạc · Đích: ${playlist.name}`;
  $('empty-library').hidden=filtered.length!==0;
  $('library').replaceChildren(...filtered.map(track => {
    const item = node('div', undefined, 'library-item'), name = node('div', undefined, 'library-track');
    name.append(node('strong',track.title,'library-title'));
    const current=draftUsage.get(track.src)||[],saved=savedUsage.get(track.src)||[];
    const note=node('p',current.length?'Có trong: '+current.map(list=>list.name).join(' · '):'Chưa có trong playlist nào','library-usage');
    note.dataset.state=current.length?'used':'unused';name.append(note);
    if(JSON.stringify(current)!==JSON.stringify(saved))name.append(node('p','Chưa lưu thay đổi · Hiện đã lưu: '+(saved.length?saved.map(list=>list.name).join(' · '):'chưa có trong playlist nào'),'library-usage-draft'));
    const add = button('Thêm', () => { playlist.tracks.push({ id: track.id, title: track.title, artist: track.artist, src: track.src, enabled: true }); markDirty(); renderTracks(); renderLibrary(); });
    add.disabled = playlist.tracks.some(t => t.src === track.src); if (add.disabled) add.textContent = 'Đã thêm';
    const actions=node('div',undefined,'library-actions');actions.append(add);
    if(track.src.startsWith('/bgm-media/'))actions.append(button('Xóa file',async()=>{
      if(busy||!confirm(`Xóa vĩnh viễn file “${track.title}” khỏi thư viện? Bài sẽ được gỡ khỏi các playlist chưa lưu. Nếu đang dùng trong playlist đã lưu trên hệ thống, bạn cần gỡ bài và lưu và áp dụng lại trước.`))return;
      setBusy(true);
      try{
        const result=await api('/api/admin/bgm/files/'+encodeURIComponent(track.src.slice('/bgm-media/'.length)),{method:'DELETE',headers:{'If-Match':version}});
        version=result.version;library=library.filter(t=>t.src!==track.src);
        for(const list of config.playlists){const remaining=list.tracks.filter(t=>t.src!==track.src);if(remaining.length!==list.tracks.length){list.tracks=remaining;markDirty();}}
        status('Đã xóa file khỏi thư viện.');renderTracks();renderLibrary();
      }catch(error){status(error.message,true);}finally{setBusy(false);}
    }));
    if(actions.children.length>1){const remove=actions.lastElementChild,more=node('details',undefined,'file-options'),summary=node('summary','Tùy chọn');more.append(summary,remove);actions.append(more);}
    item.append(name,actions);return item;
  }));
}
function render() {
  const playlist = selected(), fallback = playlist.id === config.fallbackId;
  renderPlaylists(); $('playlist-name').value = playlist.name; $('playlist-enabled').checked = playlist.enabled; $('playlist-enabled').disabled = fallback;
  $('delete-playlist').disabled = fallback; $('fallback-note').hidden = !fallback; $('schedule-fields').hidden = fallback; $('delete-files-option').hidden = fallback; $('delete-playlist-files').checked = false;
  $('starts-at').value = localTime(playlist.schedule?.startsAt); $('ends-at').value = localTime(playlist.schedule?.endsAt); $('priority').value = playlist.priority;
  renderTracks(); renderLibrary();
  views?.refresh();
}
async function load() {
  if (dirty && !confirm('Bỏ các thay đổi chưa lưu và tải lại?')) return;
  setBusy(true);
  try {
    if (!token) throw Error('Bạn cần đăng nhập tại Trang quản trị trước.');
    const identityResponse = await fetch(authApi + '/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
    const identity = await identityResponse.json(); if (!identityResponse.ok || identity.user?.role !== 'ADMIN') throw Error('Cần tài khoản admin. Hãy đăng nhập lại tại Trang quản trị.');
    const data = await api('/api/admin/bgm'); config = data.config; savedConfig=structuredClone(config); version = data.version; selectedId = config.playlists.some(p => p.id === selectedId) ? selectedId : config.fallbackId;
    library = []; let cursor = null;
    do { const result = await api('/api/admin/bgm/library' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')); if (!cursor) library.push(...result.defaults); library.push(...result.files); cursor = result.cursor; } while (cursor);
    dirty = false; pendingPlaylistFileDeletes = []; $('workspace').hidden = false; $('active').textContent = 'Cấu hình đã lưu · Playlist theo lịch: ' + data.active.name;
    status('Đã tải cấu hình.'); render();
  } catch (error) { status(error.message, true); }
  finally { setBusy(false); }
}
$('reload').onclick = load;
$('add-playlist').onclick = () => { const playlist = { id: crypto.randomUUID(), name: 'Playlist mới', enabled: true, priority: 10, schedule: { startsAt: '', endsAt: '' }, tracks: [] }; config.playlists.push(playlist); selectedId = playlist.id; markDirty(); render(); views.openPlaylist(playlist.id); $('playlist-name').focus(); };
let deleteConfirmation = null;
$('delete-playlist').onclick = () => {
  if (selectedId === config.fallbackId || busy) return;
  const playlist = selected(), name = playlist.name;
  const deleteFiles = $('delete-playlist-files').checked;
  const candidates = deleteFiles ? [...new Set(playlist.tracks.filter(track => track.src.startsWith('/bgm-media/')).map(track => track.src))].filter(src => !config.playlists.some(list => list.id !== selectedId && list.tracks.some(track => track.src === src))) : [];
  deleteConfirmation = { id: selectedId, name, deleteFiles, candidates };
  $('delete-playlist-confirm-text').textContent = deleteFiles
    ? `Xóa playlist “${name}” khỏi cấu hình đang chỉnh sửa${candidates.length ? ` và xóa vĩnh viễn ${candidates.length} file nhạc chỉ dùng trong playlist này` : ' (không có file tải lên riêng để xóa)'}. File nhạc mặc định và file được playlist khác dùng sẽ được giữ nguyên. Xóa file không thể hoàn tác.`
    : `Gỡ playlist “${name}” khỏi cấu hình đang chỉnh sửa? File nhạc trong thư viện vẫn được giữ.`;
  $('delete-playlist-confirm').hidden = false;
  $('confirm-delete-playlist').focus();
};
$('cancel-delete-playlist').onclick = () => { deleteConfirmation = null; $('delete-playlist-confirm').hidden = true; $('delete-playlist').focus(); };
$('confirm-delete-playlist').onclick = () => {
  const pending = deleteConfirmation;
  if (!pending || pending.id !== selectedId || busy) { $('delete-playlist-confirm').hidden = true; return; }
  config.playlists = config.playlists.filter(p => p.id !== pending.id);
  if (pending.deleteFiles) pendingPlaylistFileDeletes.push(...pending.candidates);
  selectedId = config.fallbackId; deleteConfirmation = null; $('delete-playlist-confirm').hidden = true;
  markDirty(); render();
  status(`Đã gỡ playlist “${pending.name}” khỏi bản chỉnh sửa.${pending.candidates.length ? ' File sẽ bị xóa sau khi lưu & áp dụng cấu hình.' : ''} Bấm Lưu & áp dụng thay đổi để hoàn tất.`);
};
$('playlist-name').oninput = event => { selected().name = event.target.value; markDirty(); renderPlaylists(); renderLibrary(); };
$('playlist-enabled').onchange = event => { selected().enabled = event.target.checked; markDirty(); renderPlaylists(); };
for (const [id, key] of [['starts-at', 'startsAt'], ['ends-at', 'endsAt']]) $(id).onchange = event => { selected().schedule[key] = utcTime(event.target.value); markDirty(); };
$('priority').onchange = event => { selected().priority = Number(event.target.value); markDirty(); };
$('search').oninput = renderLibrary;
$('library-source').onchange = renderLibrary;
$('publish').onclick = async () => {
  if (!dirty || busy) return; setBusy(true);
  try {
    const data = await api('/api/admin/bgm', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': version }, body: JSON.stringify(config) });
    version = data.version; savedConfig=structuredClone(config); dirty = false; $('active').textContent = 'Cấu hình đã lưu · Playlist theo lịch: ' + data.active.name;
    const deleted = [];
    for (const src of pendingPlaylistFileDeletes) {
      try {
        const result = await api('/api/admin/bgm/files/'+encodeURIComponent(src.slice('/bgm-media/'.length)),{method:'DELETE',headers:{'If-Match':version}});
        version=result.version; deleted.push(src); library=library.filter(track=>track.src!==src);
      } catch (error) { status(`Playlist đã được lưu, nhưng file chưa xóa: ${error.message} Hãy tải lại cấu hình rồi xóa file trong thư viện.`,true); break; }
    }
    pendingPlaylistFileDeletes=pendingPlaylistFileDeletes.filter(src=>!deleted.includes(src));
    renderLibrary();
    if (!pendingPlaylistFileDeletes.length) status(`Đã lưu và áp dụng cấu hình playlist${deleted.length?`; đã xóa ${deleted.length} file nhạc`:''}. Player đang mở nhận thay đổi trong tối đa 2 phút; chuyển lịch tự động theo giờ Việt Nam.`);
  }
  catch (error) { status(error.message, true); }
  finally { setBusy(false); }
};
$('upload').onchange = async event => {
  const input=event.currentTarget;const files = [...input.files]; if (!files.length || busy) return;
  const targetPlaylist=selected();setBusy(true);uploadController=new AbortController();
  const signal=uploadController.signal,started=Date.now();let completed=0,failed=0;
  $('upload-progress').hidden=false;$('cancel-upload').disabled=false;
  const size=bytes=>`${(bytes/1024/1024).toLocaleString('vi',{maximumFractionDigits:1})} MB`;
  const rows=files.map(file=>{
    const row=node('div',undefined,'upload-file'),title=node('strong',file.name),detail=node('span','Chờ tải · '+size(file.size)),bar=node('progress');
    bar.max=100;bar.value=0;bar.setAttribute('aria-label','Tiến trình '+file.name);row.append(title,detail,bar);return{row,detail,bar};
  });
  $('upload-files').replaceChildren(...rows.map(item=>item.row));
  const summary=()=>{ $('upload-summary').textContent=`Đã lưu ${completed}/${files.length} file${failed?` · ${failed} lỗi`:''} · ${Math.floor((Date.now()-started)/1000)} giây`; };
  summary();const clock=setInterval(summary,1000);
  $('cancel-upload').onclick=()=>{uploadController?.abort();$('cancel-upload').disabled=true;};
  $('upload-progress').scrollIntoView({behavior:'smooth',block:'nearest'});
  try {
    for (let index=0;index<files.length;index++) {
      if(signal.aborted){for(const item of rows.slice(index))item.detail.textContent='Chưa tải · Đã dừng';break;}
      const file=files[index],item=rows[index];
      try {
        if(!/\.(mp3|wav|ogg|m4a|aac)$/i.test(file.name)||!file.size||file.size>25*1024*1024)throw Error('Chọn file audio MP3, WAV, OGG, M4A, AAC từ 1 byte đến 25 MB.');
        status(`Đang tải file ${index+1}/${files.length}: ${file.name}`);
        const {track}=await uploadAudio({url:audioApi+'/api/admin/bgm/upload',token,file,signal,onProgress:progress=>{
          if(progress.phase==='processing'){item.bar.value=100;item.detail.textContent='Đã gửi 100% · Đang chờ máy chủ lưu file…';return;}
          if(progress.total){const percent=Math.min(100,Math.floor(progress.loaded/progress.total*100));item.bar.value=percent;item.detail.textContent=`${percent}% · ${size(progress.loaded)} / ${size(progress.total)}`;}
          else{item.bar.removeAttribute('value');item.detail.textContent='Đã gửi '+size(progress.loaded);}
        }});
        library.push(track);targetPlaylist.tracks.push(track);markDirty();completed++;item.bar.value=100;item.row.dataset.state='done';item.detail.textContent='Đã lưu thành công · '+size(file.size);
      } catch(error) {
        item.row.dataset.state='error';item.detail.textContent=error.message;
        if(error.name==='AbortError'){for(const next of rows.slice(index+1))next.detail.textContent='Chưa tải · Đã dừng';break;}
        failed++;if(error.status===401||error.status===403){uploadController.abort();}
      }
      summary();
    }
    status(`${signal.aborted?'Đã dừng. ':''}Đã lưu ${completed}/${files.length} file${failed?` (${failed} lỗi, xem chi tiết bên dưới)`:''}.${completed?' Bấm Lưu & áp dụng thay đổi để áp dụng playlist.':''}`,failed>0);
  } finally {
    clearInterval(clock);summary();uploadController=null;$('cancel-upload').disabled=true;input.value='';setBusy(false);renderTracks();renderLibrary();
  }
};
const beforeUnload = event => { if (dirty || uploadController) { event.preventDefault(); event.returnValue = ''; } };
window.addEventListener('beforeunload', beforeUnload);
views = createBgmViews(root, {getState:()=>({config,selectedId,dirty}), onSelect:id=>{if(busy||!config?.playlists.some(p=>p.id===id))return;selectedId=id;$('delete-playlist-confirm').hidden=true;deleteConfirmation=null;render();}});
load();

return () => { views.dispose();uploadController?.abort();window.removeEventListener('beforeunload', beforeUnload); };
}
