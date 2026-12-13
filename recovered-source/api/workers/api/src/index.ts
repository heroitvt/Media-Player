import { registerVideoUploads } from './video-uploads';
import { registerStorage } from './storage';
import { requireAdmin, requireUser, requirePlaylistAccess, playlistAccessSql } from './access';
import { hashPassword, verifyPassword } from './passwords';
import { registerAccounts } from './accounts';
import { registerPlaylistManagement } from './playlist-management';
import { notifyPlaylistPlayers, registerPlaylistEvents } from './playlist-events';
export { PlaylistEvents } from './playlist-events';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { cors } from 'hono/cors';
import { Env } from './types';
import { signJwt } from './auth';
import { computeSha256Hex, buildCacheKey, PlayNowCommand, PlaylistManifest } from '@signage/shared';

const app = new Hono<{ Bindings: Env }>();
registerPlaylistEvents(app);

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'If-None-Match', 'Range', 'x-upload-id', 'x-r2-key', 'x-part-number'],
    maxAge: 600,
    exposeHeaders: ['Content-Range', 'Accept-Ranges', 'ETag', 'X-Server-Time']
  })
);

// --- AUTH ROUTES ---
app.post('/api/auth/login', async c => {
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.username !== 'string' || typeof body.password !== 'string' || body.password.length > 200) return c.json({ error: 'Sai tài khoản hoặc mật khẩu' }, 401);
  let user = await c.env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(body.username).first<any>();
  if (!user && body.username === (c.env.ADMIN_USERNAME || 'admin') && body.password === (c.env.ADMIN_PASSWORD || 'admin123')) {
    const now = new Date().toISOString();
    await c.env.DB.prepare("INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").bind(`usr_${body.username}`, body.username, await hashPassword(body.password), 'ADMIN', now, now).run();
    user = await c.env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(body.username).first<any>();
  }
  if (!user || user.disabled || !await verifyPassword(body.password, user.password_hash)) return c.json({ error: 'Sai tài khoản hoặc mật khẩu' }, 401);
  const token = await signJwt({ sub: user.id, username: user.username, role: user.role, authVersion: user.auth_version || 0, exp: Math.floor(Date.now() / 1000) + 7 * 86400 }, c.env.JWT_SECRET || 'fallback_secret_for_local_testing_min_32_chars');
  return c.json({ token, user: { id: user.id, username: user.username, role: user.role } });
});
app.post('/api/auth/change-password', requireUser, async c => {
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.currentPassword !== 'string' || typeof body.newPassword !== 'string' || body.newPassword.length < 10 || body.newPassword.length > 200) return c.json({ error: 'Mật khẩu mới phải có 10–200 ký tự' }, 400);
  const currentUser: any = c.get('user' as never);
  const row = await c.env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(currentUser.username).first<any>();
  if (!row || !await verifyPassword(body.currentPassword, row.password_hash)) return c.json({ error: 'Mật khẩu hiện tại không chính xác' }, 400);
  await c.env.DB.prepare('UPDATE users SET password_hash = ?, auth_version = auth_version + 1, updated_at = ? WHERE id = ?').bind(await hashPassword(body.newPassword), new Date().toISOString(), row.id).run();
  return c.json({ success: true, message: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' });
});
app.get('/api/auth/me', requireUser, c => c.json({ user: c.get('user' as never) }));
app.use('/api/playlists/*', requirePlaylistAccess);
registerAccounts(app);

// --- DASHBOARD STATS ---
app.get('/api/stats/dashboard', requireAdmin, async (c) => {
  const nowUtc = new Date().toISOString();

  const totalDevicesRes = await c.env.DB.prepare('SELECT count(*) as count FROM devices').first<any>();
  const onlineDevicesRes = await c.env.DB.prepare("SELECT count(*) as count FROM devices WHERE status = 'ONLINE'").first<any>();
  const totalVideosRes = await c.env.DB.prepare('SELECT count(*) as count, sum(size_bytes) as total_bytes FROM videos WHERE deleted_at IS NULL').first<any>();
  const playlistsRes = await c.env.DB.prepare('SELECT count(*) as count FROM playlists WHERE deleted_at IS NULL').first<any>();

  return c.json({
    totalDevices: totalDevicesRes?.count || 0,
    onlineDevices: onlineDevicesRes?.count || 0,
    totalVideos: totalVideosRes?.count || 0,
    totalBytes: totalVideosRes?.total_bytes || 0,
    totalPlaylists: playlistsRes?.count || 0,
    serverTimeUtc: nowUtc
  });
});

// --- VIDEO ROUTES ---
app.get('/api/videos', requireUser, async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM videos WHERE deleted_at IS NULL ORDER BY created_at DESC'
  ).all();
  return c.json({ videos: results });
});

registerVideoUploads(app);
registerStorage(app);

// Stream video from R2 with HTTP Range 206 support
app.get('/api/videos/:id/stream', async (c) => {
  const id = c.req.param('id');
  const video = await c.env.DB.prepare('SELECT * FROM videos WHERE id = ? AND deleted_at IS NULL')
    .bind(id)
    .first<any>();

  if (!video) {
    return c.json({ error: 'Video not found' }, 404);
  }

  const rangeHeader = c.req.header('Range');
  const object = await c.env.VIDEO_BUCKET.get(video.r2_key, {
    range: rangeHeader ? c.req.raw.headers : undefined
  });

  if (!object) {
    return c.json({ error: 'File not found in storage' }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('Accept-Ranges', 'bytes');

  if (rangeHeader && object.range) {
    const range = object.range;
    const offset = 'suffix' in range ? Math.max(0, object.size - range.suffix) : range.offset ?? 0;
    const available = object.size - offset;
    const length = 'length' in range ? Math.min(range.length ?? available, available) : available;
    if (length <= 0) {
      await object.body.cancel();
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${object.size}` } });
    }
    headers.set('Content-Length', String(length));
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
    return new Response(object.body, {
      status: 206,
      headers
    });
  }

  return new Response(object.body, {
    headers
  });
});

app.patch('/api/videos/:id', requireUser, async c => {
  const id = c.req.param('id');
  const user: any = c.get('user' as never);
  const video = await c.env.DB.prepare('SELECT id, uploaded_by FROM videos WHERE id = ? AND deleted_at IS NULL').bind(id).first<{id:string; uploaded_by:string | null}>();
  if (!video) return c.json({error:'Không tìm thấy video'},404);
  if (user.role !== 'ADMIN' && video.uploaded_by !== user.id) return c.json({error:'Bạn chỉ được đổi tên video do chính mình tải lên'},403);
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200) return c.json({error:'Tên video phải có từ 1 đến 200 ký tự'},400);
  const title = body.title.trim();
  await c.env.DB.prepare('UPDATE videos SET title = ?, updated_at = ? WHERE id = ?').bind(title,new Date().toISOString(),id).run();
  return c.json({success:true,video:{id,title}});
});

app.delete('/api/videos/:id', requireUser, async c => {
  const id = c.req.param('id');
  const user: any = c.get('user' as never);
  const video = await c.env.DB.prepare('SELECT id, uploaded_by FROM videos WHERE id = ? AND deleted_at IS NULL').bind(id).first<{ id:string; uploaded_by:string | null }>();
  if (!video) return c.json({error:'Không tìm thấy video'},404);
  if (user.role !== 'ADMIN' && video.uploaded_by !== user.id) return c.json({error:'Bạn chỉ được xóa video do chính mình tải lên'},403);
  const now = new Date().toISOString();
  await c.env.DB.prepare('UPDATE videos SET deleted_at = ?, updated_at = ? WHERE id = ?').bind(now,now,id).run();
  return c.json({success:true,message:'Đã gỡ video khỏi thư viện'});
});

// --- PLAYLIST ROUTES ---
app.get('/api/playlists', requireUser, async c => {
  const user: any = c.get('user' as never);
  const sql = 'SELECT p.*, pc.code FROM playlists p LEFT JOIN playlist_codes pc ON pc.playlist_id = p.id WHERE p.deleted_at IS NULL' + (user.role === 'ADMIN' ? '' : ' AND ' + playlistAccessSql) + ' ORDER BY p.created_at DESC';
  const query = c.env.DB.prepare(sql);
  const { results } = await (user.role === 'ADMIN' ? query : query.bind(user.id, user.id)).all();
  return c.json({ playlists: results });
});

app.get('/api/playlists/:id', requireUser, async (c) => {
  const id = c.req.param('id');
  const playlist = await c.env.DB.prepare('SELECT p.*, pc.code FROM playlists p LEFT JOIN playlist_codes pc ON pc.playlist_id = p.id WHERE p.id = ? AND p.deleted_at IS NULL')
    .bind(id)
    .first<any>();

  if (!playlist) {
    return c.json({ error: 'Playlist not found' }, 404);
  }

  const { results: items } = await c.env.DB.prepare(
    `SELECT pi.*, v.title as video_title, v.r2_key, v.size_bytes, v.checksum
     FROM playlist_items pi
     JOIN videos v ON pi.video_id = v.id
     WHERE pi.playlist_id = ?
     ORDER BY pi.sort_order ASC`
  )
    .bind(id)
    .all();

  return c.json({ playlist, items });
});

registerPlaylistManagement(app, requireUser);

app.put('/api/playlists/:id/items', requireUser, async (c) => {
  const playlistId = c.req.param('id');
  const exists = await c.env.DB.prepare('SELECT id FROM playlists WHERE id = ? AND deleted_at IS NULL').bind(playlistId).first();
  if (!exists) return c.json({ error: 'Không tìm thấy playlist' }, 404);
  const body = await c.req.json().catch(() => ({}));
  const items: any[] = body.items || [];
  const now = new Date().toISOString();

  // Clear existing items and re-insert in batch
  await c.env.DB.prepare('DELETE FROM playlist_items WHERE playlist_id = ?').bind(playlistId).run();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const itemId = `pi_${Date.now()}_${i}`;
    await c.env.DB.prepare(
      `INSERT INTO playlist_items (id, playlist_id, video_id, video_version, sort_order, enabled, priority, starts_at, expires_at, expiry_policy, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        itemId,
        playlistId,
        item.videoId,
        item.videoVersion || 'v1',
        i,
        item.enabled ? 1 : 0,
        item.priority || 0,
        item.startsAt || null,
        item.expiresAt || null,
        item.expiryPolicy || 'IMMEDIATE',
        now,
        now
      )
      .run();
  }

  await c.env.DB.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').bind(now, playlistId).run();

  return c.json({ success: true, count: items.length });
});

app.post('/api/playlists/:id/publish', requireUser, async (c) => {
  const playlistId = c.req.param('id');
  const playlist = await c.env.DB.prepare('SELECT * FROM playlists WHERE id = ? AND deleted_at IS NULL').bind(playlistId).first<any>();
  if (!playlist) return c.json({ error: 'Playlist not found' }, 404);

  const { results: items } = await c.env.DB.prepare(
    `SELECT pi.*, v.title, v.r2_key, v.mime_type, v.size_bytes, v.duration_seconds, v.checksum
     FROM playlist_items pi
     JOIN videos v ON pi.video_id = v.id
     WHERE pi.playlist_id = ?
     ORDER BY pi.sort_order ASC`
  )
    .bind(playlistId)
    .all<any>();

  const newVersion = (playlist.current_version || 0) + 1;
  const origin = new URL(c.req.url).origin;

  const manifestVideos = items.map((it: any) => ({
    videoId: it.video_id,
    version: it.video_version,
    cacheKey: buildCacheKey(it.video_id, it.video_version),
    title: it.title,
    url: `${origin}/api/videos/${it.video_id}/stream`,
    mimeType: it.mime_type || 'video/mp4',
    sizeBytes: it.size_bytes || 0,
    durationSeconds: it.duration_seconds || 0,
    checksum: it.checksum || '',
    startsAt: it.starts_at,
    expiresAt: it.expires_at,
    enabled: Boolean(it.enabled),
    priority: it.priority || 0,
    expiryPolicy: it.expiry_policy || 'IMMEDIATE'
  }));

  const manifest: PlaylistManifest = {
    playlistId,
    version: newVersion,
    timezone: 'Asia/Ho_Chi_Minh',
    checksum: '',
    generatedAt: new Date().toISOString(),
    videos: manifestVideos
  };

  const rawJson = JSON.stringify(manifest.videos);
  manifest.checksum = await computeSha256Hex(rawJson);

  const fullManifestJson = JSON.stringify(manifest);
  const now = new Date().toISOString();

  // Save version snapshot for rollback capability
  await c.env.DB.prepare(
    `INSERT INTO playlist_versions (id, playlist_id, version, manifest_json, checksum, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, 'admin', ?)`
  )
    .bind(`pv_${playlistId}_${newVersion}`, playlistId, newVersion, fullManifestJson, manifest.checksum, now)
    .run();

  await c.env.DB.prepare(
    `UPDATE playlists SET current_version = ?, is_published = 1, updated_at = ?, play_now_json = NULL WHERE id = ?`
  )
    .bind(newVersion, now, playlistId)
    .run();

  await notifyPlaylistPlayers(c.env, playlistId);
  return c.json({ success: true, version: newVersion, manifest });
});

app.post('/api/playlists/:id/play-now', requireUser, async c => {
  const playlistId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const occurrence = body?.occurrence ?? 0;
  if (typeof body?.videoId !== 'string' || typeof body?.videoVersion !== 'string' ||
      !Number.isSafeInteger(occurrence) || occurrence < 0) {
    return c.json({ error: 'Vui lòng chọn video cần phát.' }, 400);
  }

  const published = await c.env.DB.prepare(
    `SELECT p.current_version, pv.manifest_json
     FROM playlists p
     JOIN playlist_versions pv ON pv.playlist_id = p.id AND pv.version = p.current_version
     WHERE p.id = ? AND p.deleted_at IS NULL AND p.is_published = 1`
  ).bind(playlistId).first<{ current_version: number; manifest_json: string }>();
  if (!published) return c.json({ error: 'Hãy xuất bản playlist trước khi dùng Phát ngay.' }, 409);
  if (body.playlistVersion !== undefined && body.playlistVersion !== published.current_version) {
    return c.json({ error: 'Playlist vừa có phiên bản mới. Hãy tải lại playlist trước khi phát.' }, 409);
  }

  const manifest: PlaylistManifest = JSON.parse(published.manifest_json);
  const matchingIndexes = manifest.videos
    .map((video, index) => video.videoId === body.videoId && video.version === body.videoVersion ? index : -1)
    .filter(index => index !== -1);
  const videoIndex = matchingIndexes[occurrence];
  if (videoIndex === undefined) return c.json({ error: 'Hãy xuất bản video này trong playlist trước khi phát.' }, 409);

  const video = await c.env.DB.prepare('SELECT id FROM videos WHERE id = ? AND deleted_at IS NULL').bind(body.videoId).first();
  if (!video) return c.json({ error: 'Video này không còn trong thư viện.' }, 404);

  const command: PlayNowCommand = {
    id: crypto.randomUUID(),
    videoIndex,
    expiresAt: new Date(Date.now() + 90_000).toISOString()
  };
  const result = await c.env.DB.prepare(
    'UPDATE playlists SET play_now_json = ? WHERE id = ? AND current_version = ? AND is_published = 1 AND deleted_at IS NULL'
  ).bind(JSON.stringify(command), playlistId, published.current_version).run();
  if (!result.meta.changes) return c.json({ error: 'Playlist vừa thay đổi. Vui lòng thử lại.' }, 409);
  await notifyPlaylistPlayers(c.env, playlistId);
  return c.json({ success: true, commandId: command.id, expiresAt: command.expiresAt });
});

type PlayNowState = PlayNowCommand & { startedAt?: string };

app.get('/api/playlists/:id/play-now/:commandId', requireUser, async c => {
  c.header('Cache-Control', 'no-store');
  const row = await c.env.DB.prepare('SELECT play_now_json FROM playlists WHERE id = ? AND deleted_at IS NULL')
    .bind(c.req.param('id')).first<{ play_now_json: string | null }>();
  const command: PlayNowState | null = row?.play_now_json ? JSON.parse(row.play_now_json) : null;
  if (!command || command.id !== c.req.param('commandId')) return c.json({ status: 'superseded' });
  if (command.startedAt) return c.json({ status: 'started', startedAt: command.startedAt });
  return c.json({ status: command.expiresAt > new Date().toISOString() ? 'pending' : 'expired' });
});

app.post('/api/public/play-now/:playlistId/:commandId/started', async c => {
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE playlists SET play_now_json = json_set(play_now_json, '$.startedAt', ?)
     WHERE id = ? AND deleted_at IS NULL AND json_extract(play_now_json, '$.id') = ?
       AND json_extract(play_now_json, '$.expiresAt') > ?
       AND json_extract(play_now_json, '$.startedAt') IS NULL`
  ).bind(now, c.req.param('playlistId'), c.req.param('commandId'), now).run();
  return c.body(null, 204);
});

app.post('/api/playlists/:id/rollback', requireUser, async (c) => {
  const playlistId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const targetVersion = body.version;

  if (!targetVersion) {
    return c.json({ error: 'Target version required' }, 400);
  }

  const ver = await c.env.DB.prepare(
    'SELECT * FROM playlist_versions WHERE playlist_id = ? AND version = ?'
  )
    .bind(playlistId, targetVersion)
    .first<any>();

  if (!ver) {
    return c.json({ error: 'Version snapshot not found' }, 404);
  }

  const now = new Date().toISOString();
  await c.env.DB.prepare('UPDATE playlists SET current_version = ?, updated_at = ?, play_now_json = NULL WHERE id = ?')
    .bind(targetVersion, now, playlistId)
    .run();

  await notifyPlaylistPlayers(c.env, playlistId);
  return c.json({ success: true, rolledBackToVersion: targetVersion });
});

// --- DEVICE MANAGEMENT & PAIRING ---
app.post('/api/devices/pairing/init', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const tempId = body.tempDeviceId || `temp_${Date.now()}`;
  // Generate 6-digit random code
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10 mins TTL
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO device_pairing_codes (code, device_temp_id, status, expires_at, created_at)
     VALUES (?, ?, 'PENDING', ?, ?)`
  )
    .bind(code, tempId, expiresAt, now)
    .run();

  return c.json({ code, tempDeviceId: tempId, expiresAt });
});

app.post('/api/devices/pairing/poll', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const tempId = body.tempDeviceId;
  if (!tempId) return c.json({ error: 'tempDeviceId required' }, 400);

  const pairing = await c.env.DB.prepare(
    `SELECT * FROM device_pairing_codes WHERE device_temp_id = ? AND status = 'APPROVED' ORDER BY created_at DESC`
  )
    .bind(tempId)
    .first<any>();

  if (!pairing) {
    return c.json({ status: 'PENDING' });
  }

  return c.json({
    status: 'APPROVED',
    deviceId: pairing.device_id,
    deviceToken: pairing.device_token_plain
  });
});

app.post('/api/devices/pairing/claim', requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { code, deviceName, playlistId } = body;

  const pairing = await c.env.DB.prepare(
    `SELECT * FROM device_pairing_codes WHERE code = ? AND status = 'PENDING'`
  )
    .bind(code)
    .first<any>();

  if (!pairing) {
    return c.json({ error: 'Mã ghép nối không hợp lệ hoặc đã hết hạn' }, 400);
  }

  const deviceId = `dev_${Date.now()}`;
  const deviceToken = `tok_${Math.random().toString(36).substring(2)}${Math.random().toString(36).substring(2)}`;
  const tokenHash = await computeSha256Hex(deviceToken);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO devices (id, name, device_token_hash, assigned_playlist_id, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'ONLINE', ?, ?)`
  )
    .bind(deviceId, deviceName || 'Smart TV webOS', tokenHash, playlistId || null, now, now)
    .run();

  await c.env.DB.prepare(
    `UPDATE device_pairing_codes
     SET status = 'APPROVED', device_id = ?, device_token_plain = ?
     WHERE code = ?`
  )
    .bind(deviceId, deviceToken, code)
    .run();

  return c.json({ success: true, deviceId, deviceName });
});

app.get('/api/devices', requireAdmin, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT d.*, p.name as playlist_name
     FROM devices d
     LEFT JOIN playlists p ON d.assigned_playlist_id = p.id
     ORDER BY d.created_at DESC`
  ).all();
  return c.json({ devices: results });
});

app.post('/api/devices/:id/heartbeat', async (c) => {
  const deviceId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE devices
     SET status = 'ONLINE',
         current_video_id = ?,
         synced_playlist_version = ?,
         last_heartbeat_at = ?,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(body.currentVideoId || null, body.syncedPlaylistVersion || 0, now, now, deviceId)
    .run();

  return c.json({ success: true, serverTime: now });
});

// --- PUBLIC MANIFEST (VÀO LINK LÀ XEM LUÔN, KHÔNG CẦN GHÉP NỐI/TOKEN) ---
function respondWithPublishedManifest(
  c: Context<{ Bindings: Env }>,
  playlist: { id: string; current_version: number; play_now_json?: string | null },
  versionRow: { checksum: string; manifest_json: string },
  now: string
) {
  const command: PlayNowCommand | undefined = playlist.play_now_json ? JSON.parse(playlist.play_now_json) : undefined;
  const playNow = command && command.expiresAt > now ? command : undefined;
  const suffix = playNow ? `-${playNow.id}` : '';
  const etag = `"${playlist.id}-v${playlist.current_version}-${versionRow.checksum}${suffix}"`;
  c.header('Cache-Control', 'no-cache');
  c.header('ETag', etag);
  c.header('X-Server-Time', now);
  if (c.req.header('If-None-Match') === etag) return c.body(null, 304);
  if (c.req.query('known') === etag) return c.body(null, 204);

  const manifest: PlaylistManifest = JSON.parse(versionRow.manifest_json);
  if (playNow) {
    const { id, videoIndex, expiresAt } = playNow;
    manifest.playNow = { id, videoIndex, expiresAt };
  }
  return c.json(manifest);
}

app.get('/api/public/manifest', async (c) => {
  const playlistIdQuery = c.req.query('playlist');
  const now = new Date().toISOString();

  let playlist: any = null;
  if (playlistIdQuery) {
    playlist = await c.env.DB.prepare('SELECT * FROM playlists WHERE id = ? AND deleted_at IS NULL')
      .bind(playlistIdQuery)
      .first<any>();
  } else {
    // Lấy playlist xuất bản mới nhất
    playlist = await c.env.DB.prepare(
      'SELECT * FROM playlists WHERE deleted_at IS NULL AND is_published = 1 AND NOT EXISTS (SELECT 1 FROM playlist_codes pc WHERE pc.playlist_id = playlists.id) ORDER BY updated_at DESC'
    ).first<any>();
    if (!playlist) {
      playlist = await c.env.DB.prepare('SELECT * FROM playlists WHERE deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM playlist_codes pc WHERE pc.playlist_id = playlists.id) ORDER BY created_at DESC').first<any>();
    }
  }

  if (!playlist) {
    return c.json({ error: 'Chưa có playlist nào được tạo' }, 404);
  }

  const versionRow = await c.env.DB.prepare(
    'SELECT * FROM playlist_versions WHERE playlist_id = ? AND version = ?'
  )
    .bind(playlist.id, playlist.current_version)
    .first<any>();

  if (!versionRow) {
    // Nếu chưa publish version, tự động sinh manifest từ items hiện tại
    const { results: items } = await c.env.DB.prepare(
      `SELECT pi.*, v.title, v.r2_key, v.mime_type, v.size_bytes, v.duration_seconds, v.checksum
       FROM playlist_items pi
       JOIN videos v ON pi.video_id = v.id
       WHERE pi.playlist_id = ?
       ORDER BY pi.sort_order ASC`
    ).bind(playlist.id).all<any>();

    const origin = new URL(c.req.url).origin;
    const manifestVideos = items.map((it: any) => ({
      videoId: it.video_id,
      version: it.video_version || 'v1',
      cacheKey: buildCacheKey(it.video_id, it.video_version || 'v1'),
      title: it.title,
      url: `${origin}/api/videos/${it.video_id}/stream`,
      mimeType: it.mime_type || 'video/mp4',
      sizeBytes: it.size_bytes || 0,
      durationSeconds: it.duration_seconds || 0,
      checksum: it.checksum || '',
      startsAt: it.starts_at,
      expiresAt: it.expires_at,
      enabled: Boolean(it.enabled),
      priority: it.priority || 0,
      expiryPolicy: it.expiry_policy || 'IMMEDIATE'
    }));

    return c.json({
      playlistId: playlist.id,
      version: playlist.current_version,
      timezone: 'Asia/Ho_Chi_Minh',
      checksum: 'live',
      generatedAt: now,
      videos: manifestVideos
    });
  }

  return respondWithPublishedManifest(c, playlist, versionRow, now);
});

// --- PLAYER MANIFEST SYNC (WITH ETAG & 304) ---
app.get('/api/player/:deviceId/manifest', async (c) => {
  const deviceId = c.req.param('deviceId');
  const now = new Date().toISOString();

  const device = await c.env.DB.prepare('SELECT * FROM devices WHERE id = ?')
    .bind(deviceId)
    .first<any>();

  if (!device || !device.assigned_playlist_id) {
    return c.json({ error: 'Device not assigned to any playlist' }, 404);
  }

  const playlist = await c.env.DB.prepare(
    'SELECT * FROM playlists WHERE id = ? AND deleted_at IS NULL'
  )
    .bind(device.assigned_playlist_id)
    .first<any>();

  if (!playlist) {
    return c.json({ error: 'Assigned playlist not found' }, 404);
  }

  // Fetch the latest published version
  const versionRow = await c.env.DB.prepare(
    'SELECT * FROM playlist_versions WHERE playlist_id = ? AND version = ?'
  )
    .bind(playlist.id, playlist.current_version)
    .first<any>();

  if (!versionRow) {
    return c.json({ error: 'Playlist has not been published yet' }, 404);
  }

  return respondWithPublishedManifest(c, playlist, versionRow, now);
});

export default app;
