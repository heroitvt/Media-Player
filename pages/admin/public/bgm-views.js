// Presentation only: every edit still goes through mountBgm's existing handlers.
export const bgmViews = ['playlists', 'schedule', 'library'];
export function bgmViewFromHash(hash = location.hash) {
  const view = hash.split('/')[1];
  return bgmViews.includes(view) ? view : 'playlists';
}
export function createBgmViews(root, {getState, onSelect}) {
  const $ = id => root.querySelector('#' + id);
  let view = bgmViewFromHash(), editorOpen = false, scheduleOpen = false;
  const make = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const action = (text, run) => { const el = make('button', text); el.type = 'button'; el.onclick = run; return el; };
  function setView(next, {announce = true} = {}) {
    const changed = view !== next;
    view = bgmViews.includes(next) ? next : 'playlists';
    if (changed) window.scrollTo({top:0});
    for (const page of root.querySelectorAll('[data-bgm-page]')) page.hidden = page.dataset.bgmPage !== view;
    for (const tab of root.querySelectorAll('[data-bgm-view]')) {
      if (tab.dataset.bgmView === view) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    $('playlist-editor').hidden = view !== 'playlists' || !editorOpen;
    if (announce) {
      history.replaceState(null, '', '#bgm/' + view);
      window.dispatchEvent(new CustomEvent('media:bgm-view', {detail:view}));
    }
  }
  function openPlaylist(id) {
    editorOpen = true; onSelect(id); setView('playlists');
    $('playlist-editor').scrollIntoView({block:'start', behavior:'smooth'});
  }
  function refresh() {
    const {config, selectedId, dirty} = getState();
    if (!config) return;
    const selected = config.playlists.find(p => p.id === selectedId);
    $('editor-name').textContent = selected.name;
    $('schedule-name').textContent = 'Lịch: ' + selected.name;
    $('schedule-editor').hidden = !scheduleOpen || selected.id === config.fallbackId;
    $('schedule-draft').hidden = !dirty;
    $('save-state').dataset.dirty = String(dirty);
    $('library-target').replaceChildren(...config.playlists.map(playlist => {
      const option = make('option', playlist.name); option.value = playlist.id; return option;
    }));
    $('library-target').value = selectedId;
    $('playlists').replaceChildren(...config.playlists.map(playlist => {
      const fallback = playlist.id === config.fallbackId;
      const card = make('article', undefined, 'playlist-card');
      const title = make('h3', playlist.name);
      const type = make('span', fallback ? 'Thường ngày' : 'Theo dịp', 'badge');
      const info = make('p', `${playlist.tracks.length} bài · ${playlist.enabled ? 'Đang bật' : 'Đã tắt'}`, 'muted');
      const edit = action('Chỉnh sửa bài nhạc', () => openPlaylist(playlist.id));
      edit.setAttribute('aria-label', 'Chỉnh sửa bài nhạc: ' + playlist.name);
      card.append(type, title, info, edit);
      if (!fallback) card.append(action('Xem / sửa lịch', () => openSchedule(playlist.id)));
      if (editorOpen && playlist.id === selectedId) card.dataset.selected = 'true';
      return card;
    }));
    const scheduled = config.playlists.filter(p => p.id !== config.fallbackId);
    const formatTime = value => {
      if (!value || !Number.isFinite(Date.parse(value))) return 'Chưa đặt';
      return new Intl.DateTimeFormat('vi-VN', {timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
    };
    $('schedules').replaceChildren(...scheduled.map(playlist => {
      const row = make('tr');
      const name = make('td', playlist.name);
      const time = make('td'); time.append(make('div', formatTime(playlist.schedule?.startsAt)), make('div', '→ ' + formatTime(playlist.schedule?.endsAt), 'muted'));
      const priority = make('td', String(playlist.priority));
      const start = Date.parse(playlist.schedule?.startsAt), end = Date.parse(playlist.schedule?.endsAt), now = Date.now();
      const label = !playlist.enabled ? 'Đã tắt' : !Number.isFinite(start) || !Number.isFinite(end) ? 'Chưa đặt đủ lịch' : now < start ? 'Chưa đến lịch' : now >= end ? 'Hết hạn' : 'Trong thời gian hiệu lực';
      const state = make('td'); state.append(make('span', label, 'badge'));
      const cell = make('td'); const edit = action('Sửa lịch', () => openSchedule(playlist.id)); edit.setAttribute('aria-label','Sửa lịch: '+playlist.name); cell.append(edit);
      row.append(name, time, priority, state, cell); return row;
    }));
    $('empty-schedules').hidden = scheduled.length !== 0;
    $('schedule-fallback').textContent = 'Phát ngoài lịch: ' + config.playlists.find(p => p.id === config.fallbackId).name + '. Lịch trong bảng phản ánh bản chỉnh sửa; playlist đang áp dụng được ghi ở phía trên.';
    setView(view, {announce:false});
  }
  function openSchedule(id) {
    scheduleOpen = true; onSelect(id); setView('schedule');
    $('schedule-editor').scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  for (const tab of root.querySelectorAll('[data-bgm-view]')) tab.onclick = () => setView(tab.dataset.bgmView);
  $('close-editor').onclick = () => { editorOpen = false; refresh(); $('add-playlist').focus(); };
  $('close-schedule').onclick = () => { scheduleOpen = false; refresh(); root.querySelector('[data-bgm-view="schedule"]').focus(); };
  $('choose-tracks').onclick = () => { setView('library'); $('library-target').focus(); };
  $('return-playlist').onclick = () => { const {selectedId} = getState(); if (selectedId) openPlaylist(selectedId); };
  $('library-target').onchange = event => onSelect(event.target.value);
  $('upload-trigger').onclick = () => $('upload').click();
  const navigate = event => setView(event.detail, {announce:false});
  const hashChange = () => { if (location.hash.startsWith('#bgm')) setView(bgmViewFromHash(), {announce:false}); };
  window.addEventListener('media:bgm-view', navigate);
  window.addEventListener('hashchange', hashChange);
  const timer = setInterval(() => { if (view === 'schedule' && !root.activeElement?.closest?.('#schedules')) refresh(); }, 30000);
  setView(view, {announce:false});
  return {refresh, setView, openPlaylist, dispose() { clearInterval(timer); window.removeEventListener('media:bgm-view',navigate); window.removeEventListener('hashchange',hashChange); }};
}
