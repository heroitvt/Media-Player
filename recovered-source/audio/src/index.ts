import { Hono } from 'hono';
import { cors } from 'hono/cors';
import defaults from './default-ads.json';

type Ad = { id: string; title: string; artist: string; src: string; enabled: boolean };
type Env = { AUDIO_BUCKET: R2Bucket; ASSETS: Fetcher; ADMIN_ORIGIN: string; AUTH_API: string; AUTH_SERVICE: Fetcher };
const app = new Hono<{ Bindings: Env }>();
const manifestKey = 'ads-manifest.json';
const initialAds: Ad[] = defaults.map(ad => ({ ...ad, id: String(ad.id), src: '/' + ad.src, enabled: true }));
app.use('/api/*', cors({ origin: (origin, c) => origin === c.env.ADMIN_ORIGIN ? origin : '', allowMethods: ['GET','PUT','POST','DELETE','OPTIONS'], allowHeaders: ['Authorization','Content-Type','If-Match'], exposeHeaders: ['ETag'] }));
app.use('/api/admin/*', async (c, next) => {
  const authorization = c.req.header('Authorization');
  if (!authorization?.startsWith('Bearer ')) return c.json({ error: 'Cần đăng nhập admin' }, 401);
  try {
    const response = await c.env.AUTH_SERVICE.fetch(new Request(`${c.env.AUTH_API}/api/auth/me`, { headers: { Authorization: authorization }, signal: AbortSignal.timeout(8000) }));
    if (!response.ok) return c.json({ error: 'Không xác thực được phiên admin' }, response.status === 401 || response.status === 403 ? 401 : 503);
    const identity = await response.json() as { user?: { role?: string } };
    if (identity.user?.role !== 'ADMIN') return c.json({ error: 'Chỉ admin được quản lý audio' }, 403);
  } catch { return c.json({ error: 'Dịch vụ đăng nhập tạm thời không khả dụng' }, 503); }
  await next();
});
async function readManifest(bucket: R2Bucket) {
  const object = await bucket.get(manifestKey);
  return { ads: object ? await object.json<Ad[]>() : [], etag: object?.httpEtag || '"initial"', exists: !!object };
}
app.get('/api/ads', async c => {
  const data = await readManifest(c.env.AUDIO_BUCKET);
  c.header('Cache-Control', 'no-store');
  return c.json({ version: data.etag, ads: data.ads.filter(ad => ad.enabled) });
});
app.get('/api/admin/ads', async c => {
  const data = await readManifest(c.env.AUDIO_BUCKET);
  c.header('ETag', data.etag); c.header('Cache-Control','no-store');
  return c.json({ ads: data.ads, version: data.etag });
});
app.put('/api/admin/ads', async c => {
  const body = await c.req.json().catch(() => null);
  const ads = body?.ads;
  if (!Array.isArray(ads) || ads.length > 200 || ads.some(ad => !ad || typeof ad.id !== 'string' || typeof ad.title !== 'string' || !ad.title.trim() || ad.title.length > 200 || typeof ad.artist !== 'string' || ad.artist.length > 200 || typeof ad.enabled !== 'boolean' || typeof ad.src !== 'string' || !(initialAds.some(original => original.src === ad.src) || /^\/media\/[a-f0-9-]+\.(mp3|wav|ogg|m4a|aac)$/.test(ad.src))) || new Set(ads.map(ad => ad.id)).size !== ads.length) return c.json({ error: 'Danh sách quảng cáo không hợp lệ' }, 400);
  const current = await readManifest(c.env.AUDIO_BUCKET);
  if (c.req.header('If-Match') !== current.etag) return c.json({ error: 'Danh sách đã được cập nhật ở nơi khác. Hãy tải lại.' }, 409);
  for (const ad of ads) if (ad.src.startsWith('/media/') && !await c.env.AUDIO_BUCKET.head(ad.src.slice(1))) return c.json({error: 'File quảng cáo không tồn tại'}, 400);
  const result = await c.env.AUDIO_BUCKET.put(manifestKey, JSON.stringify(ads.map(({id,title,artist,src,enabled}) => ({id,title,artist,src,enabled}))), { onlyIf: current.exists ? { etagMatches: current.etag.replaceAll('"','') } : { etagDoesNotMatch: '*' }, httpMetadata: { contentType: 'application/json' } });
  if (!result) return c.json({ error: 'Có cập nhật đồng thời. Hãy tải lại.' }, 409);
  return c.json({ version: result.httpEtag });
});
function libraryTitle(file: R2Object) {
  if (file.customMetadata?.title) return file.customMetadata.title;
  const encoded = file.httpMetadata?.contentDisposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) { try { return decodeURIComponent(encoded).replace(/\.[^.]+$/, ''); } catch {} }
  return file.key.split('/').pop();
}
app.get('/api/admin/library', async c => {
  const cursor = c.req.query('cursor');
  const result = await c.env.AUDIO_BUCKET.list({ prefix: 'media/', limit: 100, cursor, include: ['httpMetadata', 'customMetadata'] });
  c.header('Cache-Control', 'no-store');
  return c.json({ files: result.objects.map(file => ({
    key: file.key, src: '/' + file.key,
    title: libraryTitle(file),
    size: file.size, uploadedAt: file.uploaded.toISOString(),
    contentType: file.httpMetadata?.contentType || 'audio/mpeg'
  })), cursor: result.truncated ? result.cursor : null });
});
app.delete('/api/admin/library/:file', async c => {
  const file = c.req.param('file');
  if (!/^[a-f0-9-]+\.(mp3|wav|ogg|m4a|aac)$/.test(file)) return c.json({error:'File không hợp lệ'},400);
  const current = await readManifest(c.env.AUDIO_BUCKET);
  if (c.req.header('If-Match') !== current.etag) return c.json({error:'Danh sách đã thay đổi, vui lòng thử lại'},409);
  const src = '/media/' + file;
  const remaining = current.ads.filter(ad => ad.src !== src);
  const saved = await c.env.AUDIO_BUCKET.put(manifestKey, JSON.stringify(remaining), {onlyIf:current.exists ? {etagMatches:current.etag.replaceAll('"','')} : {etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/json'}});
  if (!saved) return c.json({error:'Danh sách đã thay đổi, vui lòng thử lại'},409);
  try { await c.env.AUDIO_BUCKET.delete('media/' + file); }
  catch { return c.json({error:'Đã gỡ khỏi danh sách phát nhưng chưa xóa được file trong kho. Hãy thử xóa lại.'},500); }
  return c.json({success:true, version:saved.httpEtag});
});
app.post('/api/admin/upload', async c => {
  const maxBytes = 25 * 1024 * 1024;
  if (Number(c.req.header('Content-Length')) > maxBytes + 65536) return c.json({error: 'File tối đa 25 MB'}, 413);
  const form = await c.req.formData(); const file = form.get('file');
  if (!(file instanceof File) || file.size === 0 || file.size > maxBytes) return c.json({ error: 'Chọn file audio tối đa 25 MB' }, 400);
  const ext = file.name.split('.').pop()?.toLowerCase();
  const mime: Record<string,string> = {mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',aac:'audio/aac'};
  if (!ext || !mime[ext]) return c.json({ error: 'Chỉ hỗ trợ MP3, WAV, OGG, M4A, AAC' }, 400);
  const key = `media/${crypto.randomUUID()}.${ext}`;
  await c.env.AUDIO_BUCKET.put(key, file.stream(), { httpMetadata: { contentType: mime[ext] }, customMetadata: { title: file.name.replace(/\.[^.]+$/, '').slice(0,200) } });
  return c.json({ src: '/' + key, title: file.name.replace(/\.[^.]+$/, '') });
});
app.get('/media/:file', async c => {
  if (!/^[a-f0-9-]+\.(mp3|wav|ogg|m4a|aac)$/.test(c.req.param('file'))) return c.notFound();
  const object = await c.env.AUDIO_BUCKET.get('media/' + c.req.param('file'), { range: c.req.raw.headers });
  if (!object) return c.notFound();
  const headers = new Headers(); object.writeHttpMetadata(headers);
  headers.set('ETag',object.httpEtag); headers.set('Accept-Ranges','bytes'); headers.set('Cache-Control','public, max-age=31536000, immutable');
  const range = object.range as { offset: number; length: number } | undefined;
  if (range) headers.set('Content-Range',`bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
  headers.set('Content-Length', String(range?.length ?? object.size));
  return new Response(object.body, { status: range ? 206 : 200, headers });
});
app.all('/api/*', c => c.json({error:'Not found'},404));
app.all('*', c => c.env.ASSETS.fetch(c.req.raw));
app.onError((error,c) => { console.error(error); return c.json({error:'Dịch vụ audio gặp lỗi. Vui lòng thử lại.'},500); });
export default app;
