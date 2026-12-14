export function mountBgm(root = document) {
const audioApi = 'https://vnvc-audio.pages.dev';
const authApi = 'https://lg-video-signage-api.heroit8x.workers.dev';
const token = localStorage.getItem('lg_admin_jwt');
const $ = id => root.querySelector('#' + id);
let config, version, selectedId, library = [], dirty = false, busy = false;
const selected = () => config?.playlists.find(playlist => playlist.id === selectedId);
function status(text, error = false) { $('status').textContent = text; $('status').dataset.error = String(error); }
function markDirty() { dirty = true; $('publish').disabled = busy; }
function setBusy(value) { busy = value; $('workspace').inert = value; $('publish').disabled = value || !dirty; $('reload').disabled = value; $('upload').disabled = value; $('add-playlist').disabled = value; }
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
  $('playlists').replaceChildren(...config.playlists.map(playlist => {
    const fallback = playlist.id === config.fallbackId;
    const item = button(`${playlist.name}${fallback ? ' · Thường ngày' : ''}${!playlist.enabled ? ' · Tắt' : ''}`, () => { selectedId = playlist.id; render(); });
    item.setAttribute('aria-pressed', String(playlist.id === selectedId)); return item;
  }));
}
function renderTracks() {
  const playlist = selected();
  $('track-count').textContent = `(${playlist.tracks.length} bài)`;
  $('empty-tracks').hidden = playlist.tracks.length !== 0;
  $('tracks').replaceChildren(...playlist.tracks.map((track, index) => {
    const row = node('tr'), enabledCell = node('td'), nameCell = node('td'), orderCell = node('td'), removeCell = node('td');
    const enabled = node('input'); enabled.type = 'checkbox'; enabled.checked = track.enabled; enabled.setAttribute('aria-label', 'Bật ' + track.title); enabled.onchange = () => { track.enabled = enabled.checked; markDirty(); }; enabledCell.append(enabled);
    const title = node('input'); title.type = 'text'; title.value = track.title; title.maxLength = 200; title.setAttribute('aria-label', 'Tên bài ' + (index + 1)); title.oninput = () => { track.title = title.value; markDirty(); };
    const artist = node('input'); artist.type = 'text'; artist.value = track.artist; artist.maxLength = 200; artist.setAttribute('aria-label', 'Nghệ sĩ bài ' + (index + 1)); artist.oninput = () => { track.artist = artist.value; markDirty(); }; nameCell.className = 'track-title'; nameCell.append(title, artist);
    for (const [label, offset] of [['↑', -1], ['↓', 1]]) { const move = button(label, () => { const other = index + offset; [playlist.tracks[index], playlist.tracks[other]] = [playlist.tracks[other], playlist.tracks[index]]; markDirty(); renderTracks(); }); move.disabled = index + offset < 0 || index + offset >= playlist.tracks.length; move.setAttribute('aria-label', `${label === '↑' ? 'Đưa lên' : 'Đưa xuống'} bài ${index + 1}`); orderCell.append(move); }
    removeCell.append(button('Gỡ', () => { playlist.tracks.splice(index, 1); markDirty(); renderTracks(); renderLibrary(); }));
    row.append(enabledCell, nameCell, orderCell, removeCell); return row;
  }));
}
function renderLibrary() {
  const query = $('search').value.toLocaleLowerCase('vi');
  const playlist = selected();
  const filtered = library.filter(track => (track.title + ' ' + track.artist).toLocaleLowerCase('vi').includes(query));
  $('library').replaceChildren(...filtered.map(track => {
    const item = node('div', undefined, 'library-item'), name = node('span', track.title);
    const add = button('Thêm', () => { playlist.tracks.push({ id: track.id, title: track.title, artist: track.artist, src: track.src, enabled: true }); markDirty(); renderTracks(); renderLibrary(); });
    add.disabled = playlist.tracks.some(t => t.src === track.src); if (add.disabled) add.textContent = 'Đã thêm'; item.append(name, add); return item;
  }));
}
function render() {
  const playlist = selected(), fallback = playlist.id === config.fallbackId;
  renderPlaylists(); $('playlist-name').value = playlist.name; $('playlist-enabled').checked = playlist.enabled; $('playlist-enabled').disabled = fallback;
  $('delete-playlist').disabled = fallback; $('fallback-note').hidden = !fallback; $('schedule-fields').hidden = fallback;
  $('starts-at').value = localTime(playlist.schedule?.startsAt); $('ends-at').value = localTime(playlist.schedule?.endsAt); $('priority').value = playlist.priority;
  renderTracks(); renderLibrary();
}
async function load() {
  if (dirty && !confirm('Bỏ các thay đổi chưa xuất bản và tải lại?')) return;
  setBusy(true);
  try {
    if (!token) throw Error('Bạn cần đăng nhập tại Trang quản trị trước.');
    const identityResponse = await fetch(authApi + '/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
    const identity = await identityResponse.json(); if (!identityResponse.ok || identity.user?.role !== 'ADMIN') throw Error('Cần tài khoản admin. Hãy đăng nhập lại tại Trang quản trị.');
    const data = await api('/api/admin/bgm'); config = data.config; version = data.version; selectedId = config.playlists.some(p => p.id === selectedId) ? selectedId : config.fallbackId;
    library = []; let cursor = null;
    do { const result = await api('/api/admin/bgm/library' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')); if (!cursor) library.push(...result.defaults); library.push(...result.files); cursor = result.cursor; } while (cursor);
    dirty = false; $('workspace').hidden = false; $('active').textContent = 'Đang áp dụng: ' + data.active.name;
    status('Đã tải cấu hình. Mọi thay đổi chỉ có hiệu lực sau khi bấm Xuất bản.'); render();
  } catch (error) { status(error.message, true); }
  finally { setBusy(false); }
}
$('reload').onclick = load;
$('add-playlist').onclick = () => { const playlist = { id: crypto.randomUUID(), name: 'Playlist mới', enabled: true, priority: 10, schedule: { startsAt: '', endsAt: '' }, tracks: [] }; config.playlists.push(playlist); selectedId = playlist.id; markDirty(); render(); $('playlist-name').focus(); };
$('delete-playlist').onclick = () => { if (selectedId === config.fallbackId) return; config.playlists = config.playlists.filter(p => p.id !== selectedId); selectedId = config.fallbackId; markDirty(); render(); };
$('playlist-name').oninput = event => { selected().name = event.target.value; markDirty(); renderPlaylists(); };
$('playlist-enabled').onchange = event => { selected().enabled = event.target.checked; markDirty(); renderPlaylists(); };
for (const [id, key] of [['starts-at', 'startsAt'], ['ends-at', 'endsAt']]) $(id).onchange = event => { selected().schedule[key] = utcTime(event.target.value); markDirty(); };
$('priority').onchange = event => { selected().priority = Number(event.target.value); markDirty(); };
$('search').oninput = renderLibrary;
$('publish').onclick = async () => {
  if (!dirty || busy) return; setBusy(true);
  try { const data = await api('/api/admin/bgm', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': version }, body: JSON.stringify(config) }); version = data.version; dirty = false; $('active').textContent = 'Đang áp dụng: ' + data.active.name; status('Đã xuất bản. Player đang mở nhận thay đổi trong tối đa 2 phút; chuyển lịch tự động theo giờ Việt Nam.'); }
  catch (error) { status(error.message, true); }
  finally { setBusy(false); }
};
$('upload').onchange = async event => {
  const files = [...event.target.files]; if (!files.length || busy) return; setBusy(true);
  try {
    for (const file of files) { status('Đang tải: ' + file.name); const form = new FormData(); form.append('file', file); const { track } = await api('/api/admin/bgm/upload', { method: 'POST', body: form }); library.push(track); selected().tracks.push(track); markDirty(); }
    status('Đã tải file và thêm vào playlist. Bấm Xuất bản để áp dụng.');
  } catch (error) { status(error.message, true); }
  finally { event.target.value = ''; setBusy(false); renderTracks(); renderLibrary(); }
};
const beforeUnload = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
window.addEventListener('beforeunload', beforeUnload);
load();

return () => window.removeEventListener('beforeunload', beforeUnload);
}
