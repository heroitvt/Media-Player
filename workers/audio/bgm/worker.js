import defaults from './defaults.js';
import { selectPlaylist } from '../../../pages/audio/public/bgm-schedule.js';
const manifestKey = 'bgm-manifest.json';
const initialVersion = '"bgm-default-v1"';
const filePattern = /^[a-f0-9-]+\.(mp3|wav|ogg|m4a|aac)$/;
const defaultSources = new Set(defaults.map(track => track.src));
const initialConfig = () => ({ fallbackId: 'everyday', playlists: [{ id: 'everyday', name: 'Nhạc thường ngày', enabled: true, priority: 0, schedule: null, tracks: defaults }] });
async function readConfig(bucket) {
  const object = await bucket.get(manifestKey);
  return { config: object ? await object.json() : initialConfig(), version: object?.httpEtag || initialVersion, object };
}
function validateConfig(input) {
  if (!input || !Array.isArray(input.playlists) || !input.playlists.length || input.playlists.length > 30 || typeof input.fallbackId !== 'string') throw Error('Cần có 1–30 playlist và một playlist thường ngày.');
  const ids = new Set(); let total = 0;
  const playlists = input.playlists.map(playlist => {
    if (!playlist || typeof playlist.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(playlist.id) || ids.has(playlist.id) || typeof playlist.name !== 'string' || !playlist.name.trim() || playlist.name.length > 120 || typeof playlist.enabled !== 'boolean' || !Number.isInteger(playlist.priority) || playlist.priority < 0 || playlist.priority > 100 || !Array.isArray(playlist.tracks) || playlist.tracks.length > 300) throw Error('Playlist không hợp lệ hoặc trùng mã.');
    ids.add(playlist.id); total += playlist.tracks.length;
    const fallback = playlist.id === input.fallbackId;
    let schedule = null;
    if (!fallback) {
      const start = Date.parse(playlist.schedule?.startsAt), end = Date.parse(playlist.schedule?.endsAt);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw Error('Playlist theo dịp cần thời gian bắt đầu và kết thúc hợp lệ.');
      schedule = { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() };
    } else if (!playlist.enabled) throw Error('Playlist thường ngày phải được bật.');
    const trackIds = new Set();
    const tracks = playlist.tracks.map(track => {
      if (!track || typeof track.id !== 'string' || !track.id || track.id.length > 160 || trackIds.has(track.id) || typeof track.title !== 'string' || !track.title.trim() || track.title.length > 200 || typeof track.artist !== 'string' || track.artist.length > 200 || typeof track.enabled !== 'boolean' || typeof track.src !== 'string' || !(defaultSources.has(track.src) || /^\/bgm-media\/[a-f0-9-]+\.(mp3|wav|ogg|m4a|aac)$/.test(track.src))) throw Error('Bài nhạc không hợp lệ, trùng mã hoặc đường dẫn không thuộc thư viện.');
      trackIds.add(track.id);
      return { id: track.id, title: track.title.trim(), artist: track.artist, src: track.src, enabled: track.enabled };
    });
    if (playlist.enabled && !tracks.some(track => track.enabled)) throw Error('Playlist được bật cần ít nhất một bài nhạc đang bật.');
    return { id: playlist.id, name: playlist.name.trim(), enabled: playlist.enabled, priority: playlist.priority, schedule, tracks };
  });
  if (!ids.has(input.fallbackId) || total > 3000) throw Error('Thiếu playlist thường ngày hoặc quá 3.000 bài trong cấu hình.');
  return { fallbackId: input.fallbackId, playlists };
}
export function withBgm(base, { localAuth = false } = {}) {
  return { async fetch(request, env, ctx) {
    const url = new URL(request.url), route = url.pathname;
    if (route !== '/api/bgm' && !route.startsWith('/api/admin/bgm') && !route.startsWith('/bgm-media/')) return base.fetch(request, env, ctx);
    const origin = request.headers.get('Origin');
    const cors = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (origin === env.ADMIN_ORIGIN) cors['Access-Control-Allow-Origin'] = origin;
    const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { ...cors, ...headers } });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match', 'Access-Control-Expose-Headers': 'ETag' } });
    try {
      if (route.startsWith('/api/admin/')) {
        const authorization = request.headers.get('Authorization');
        if (!authorization?.startsWith('Bearer ')) return json({ error: 'Cần đăng nhập admin.' }, 401);
        let identity;
        try {
          const authRequest = new Request(`${env.AUTH_API}/api/auth/me`, { headers: { Authorization: authorization }, signal: AbortSignal.timeout(8000) });
          const response = await (localAuth ? fetch(authRequest) : env.AUTH_SERVICE.fetch(authRequest));
          if (!response.ok) return json({ error: 'Phiên đăng nhập không hợp lệ.' }, response.status === 401 || response.status === 403 ? 401 : 503);
          identity = await response.json();
        } catch { return json({ error: 'Dịch vụ đăng nhập tạm thời không khả dụng.' }, 503); }
        if (identity.user?.role !== 'ADMIN') return json({ error: 'Chỉ admin được quản lý nhạc nền.' }, 403);
      }
      if (route === '/api/bgm' && request.method === 'GET') {
        const { config, version } = await readConfig(env.AUDIO_BUCKET);
        return json({ config, version, active: selectPlaylist(config), serverTimeUtc: new Date().toISOString() });
      }
      if (route === '/api/admin/bgm' && request.method === 'GET') {
        const { config, version } = await readConfig(env.AUDIO_BUCKET);
        return json({ config, version, active: selectPlaylist(config) }, 200, { ETag: version, 'Access-Control-Expose-Headers': 'ETag' });
      }
      if (route === '/api/admin/bgm' && request.method === 'PUT') {
        if (Number(request.headers.get('Content-Length')) > 2 * 1024 * 1024) return json({ error: 'Cấu hình quá lớn.' }, 413);
        let config;
        try { config = validateConfig(await request.json()); } catch (error) { return json({ error: error.message }, 400); }
        const current = await readConfig(env.AUDIO_BUCKET);
        if (request.headers.get('If-Match') !== current.version) return json({ error: 'Có người vừa sửa cấu hình. Hãy tải lại trước khi lưu và áp dụng.' }, 409);
        config.deletedSources = current.config.deletedSources || [];
        for (const src of new Set(config.playlists.flatMap(playlist => playlist.tracks).map(track => track.src))) {
          if (config.deletedSources.includes(src)) return json({ error: 'Một file nhạc đã bị xóa. Hãy gỡ bài đó khỏi playlist.' }, 400);
          if (src.startsWith('/bgm-media/') && !await env.AUDIO_BUCKET.head('bgm-files/' + src.slice('/bgm-media/'.length))) return json({ error: 'Một file nhạc đã không còn trong thư viện.' }, 400);
        }
        const saved = await env.AUDIO_BUCKET.put(manifestKey, JSON.stringify(config), { onlyIf: current.object ? { etagMatches: current.version.replaceAll('"', '') } : { etagDoesNotMatch: '*' }, httpMetadata: { contentType: 'application/json' } });
        if (!saved) return json({ error: 'Có cập nhật đồng thời. Hãy tải lại.' }, 409);
        return json({ version: saved.httpEtag, active: selectPlaylist(config) });
      }
      if (route === '/api/admin/bgm/library' && request.method === 'GET') {
        const {config}=await readConfig(env.AUDIO_BUCKET);
        const listed = await env.AUDIO_BUCKET.list({ prefix: 'bgm-files/', cursor: url.searchParams.get('cursor') || undefined, limit: 100, include: ['httpMetadata', 'customMetadata'] });
        return json({ defaults, files: listed.objects.filter(file=>!config.deletedSources?.includes('/bgm-media/'+file.key.slice(10))).map(file => ({ id: file.key.slice(10), title: file.customMetadata?.title || file.key.slice(10), artist: 'VNVC BGM', src: '/bgm-media/' + file.key.slice(10), enabled: true, size: file.size })), cursor: listed.truncated ? listed.cursor : null });
      }
      if(route.startsWith('/api/admin/bgm/files/') && request.method==='DELETE') {
        const file=route.slice('/api/admin/bgm/files/'.length);
        if(!filePattern.test(file))return json({error:'Chỉ được xóa file nhạc đã tải lên.'},400);
        const src='/bgm-media/'+file,current=await readConfig(env.AUDIO_BUCKET);
        if(request.headers.get('If-Match')!==current.version)return json({error:'Cấu hình đã thay đổi. Hãy tải lại trước khi xóa.'},409);
        const used=current.config.playlists.filter(playlist=>playlist.tracks.some(track=>track.src===src));
        if(used.length)return json({error:'Bài đang được dùng trong playlist: '+used.map(p=>p.name).join(', ')+'. Hãy gỡ bài và lưu và áp dụng lại trước khi xóa file.'},409);
        // Reserve deletion in the same conditional manifest used by publication.
        // A concurrent publish cannot reference a file being deleted.
        const config={...current.config,deletedSources:[...new Set([...(current.config.deletedSources||[]),src])]};
        const saved=await env.AUDIO_BUCKET.put(manifestKey,JSON.stringify(config),{onlyIf:current.object?{etagMatches:current.version.replaceAll('"','')}:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/json'}});
        if(!saved)return json({error:'Có cập nhật đồng thời. Hãy tải lại trước khi xóa.'},409);
        await env.AUDIO_BUCKET.delete('bgm-files/'+file);
        return json({deleted:true,version:saved.httpEtag});
      }
      if (route === '/api/admin/bgm/upload' && request.method === 'POST') {
        const max = 25 * 1024 * 1024;
        if (Number(request.headers.get('Content-Length')) > max + 65536) return json({ error: 'File tối đa 25 MB.' }, 413);
        const file = (await request.formData()).get('file');
        if (!(file instanceof File) || !file.size || file.size > max) return json({ error: 'Chọn file audio từ 1 byte đến 25 MB.' }, 400);
        const ext = file.name.split('.').pop().toLowerCase();
        const mime = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac' };
        if (!mime[ext]) return json({ error: 'Chỉ hỗ trợ MP3, WAV, OGG, M4A, AAC.' }, 400);
        const id = crypto.randomUUID() + '.' + ext, title = file.name.replace(/\.[^.]+$/, '').slice(0, 200) || 'Nhạc nền';
        await env.AUDIO_BUCKET.put('bgm-files/' + id, file.stream(), { httpMetadata: { contentType: mime[ext] }, customMetadata: { title } });
        return json({ track: { id, title, artist: 'VNVC BGM', src: '/bgm-media/' + id, enabled: true } }, 201);
      }
      if (route.startsWith('/bgm-media/') && ['GET', 'HEAD'].includes(request.method)) {
        const file = route.slice('/bgm-media/'.length);
        if (!filePattern.test(file)) return json({ error: 'Không tìm thấy file.' }, 404);
        const object = await env.AUDIO_BUCKET.get('bgm-files/' + file, { range: request.headers });
        if (!object) return json({ error: 'Không tìm thấy file.' }, 404);
        const headers = new Headers(); object.writeHttpMetadata(headers);
        headers.set('ETag', object.httpEtag); headers.set('Accept-Ranges', 'bytes'); headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        const range = request.headers.has('Range') ? object.range : undefined;
        if (range) headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
        headers.set('Content-Length', String(range?.length || object.size));
        if (request.method === 'HEAD') await object.body.cancel();
        return new Response(request.method === 'HEAD' ? null : object.body, { status: range ? 206 : 200, headers });
      }
      return json({ error: 'Not found' }, 404);
    } catch (error) { console.error('BGM API error', error); return json({ error: 'Không xử lý được yêu cầu nhạc nền.' }, 500); }
  } };
}
