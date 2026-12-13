import { Hono, type MiddlewareHandler } from 'hono';
import type { Env } from './types';
import { notifyPlaylistPlayers } from './playlist-events';

type Playlist = { id: string; name: string; description: string; loop_infinite: number };

export function generatePlaylistCode(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
}

export function registerPlaylistManagement(app: Hono<{ Bindings: Env }>, requireAdmin: MiddlewareHandler) {
  async function create(db: D1Database, name: string, withCode: boolean, source?: Playlist, description = '', ownerId: string | null = null) {
    const id = `pl_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = withCode ? generatePlaylistCode() : null;
      const statements = [db.prepare(
        `INSERT INTO playlists (id, name, description, current_version, loop_infinite, is_published, created_at, updated_at, owner_id)
         VALUES (?, ?, ?, 1, ?, 0, ?, ?, ?)`
      ).bind(id, name, source?.description ?? description, source?.loop_infinite ?? 1, now, now, ownerId)];
      if (code) statements.push(db.prepare('INSERT INTO playlist_codes (code, playlist_id, created_at) VALUES (?, ?, ?)').bind(code, id, now));
      if (source) {
        statements.push(db.prepare(
          `INSERT INTO playlist_items (id, playlist_id, video_id, video_version, sort_order, enabled, priority, starts_at, expires_at, expiry_policy, created_at, updated_at)
           SELECT ? || id, ?, video_id, video_version, sort_order, enabled, priority, starts_at, expires_at, expiry_policy, ?, ? FROM playlist_items WHERE playlist_id = ?`
        ).bind(id + ':', id, now, now, source.id));
        statements.push(db.prepare(
          `INSERT INTO schedules (id, playlist_item_id, playlist_id, video_id, starts_at, expires_at, enabled, priority, expiry_policy, timezone, created_at, updated_at)
           SELECT ? || id, ? || playlist_item_id, ?, video_id, starts_at, expires_at, enabled, priority, expiry_policy, timezone, ?, ? FROM schedules WHERE playlist_id = ?`
        ).bind(id + ':', id + ':', id, now, now, source.id));
      }
      try {
        await db.batch(statements);
        return { success: true, playlistId: id, code };
      } catch (error) {
        if (!code || !String(error).includes('UNIQUE constraint failed: playlist_codes.code')) throw error;
      }
    }
    throw new Error('Không tạo được mã duy nhất, vui lòng thử lại');
  }

  app.post('/api/playlists', requireAdmin, async c => {
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 200) return c.json({ error: 'Tên playlist phải có từ 1 đến 200 ký tự' }, 400);
    return c.json(await create(c.env.DB, body.name.trim(), body.withCode === true || (c.get('user' as never) as any).role === 'USER', undefined, typeof body.description === 'string' ? body.description : '', (c.get('user' as never) as any).id));
  });

  app.patch('/api/playlists/:id', requireAdmin, async c => {
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 200) return c.json({ error: 'Tên playlist phải có từ 1 đến 200 ký tự' }, 400);
    // Renaming must not change the shared player's latest-playlist selection.
    const result = await c.env.DB.prepare('UPDATE playlists SET name = ? WHERE id = ? AND deleted_at IS NULL').bind(body.name.trim(), c.req.param('id')).run();
    if (!result.meta.changes) return c.json({ error: 'Không tìm thấy playlist' }, 404);
    return c.json({ success: true });
  });

  app.post('/api/playlists/:id/copy', requireAdmin, async c => {
    const source = await c.env.DB.prepare('SELECT * FROM playlists WHERE id = ? AND deleted_at IS NULL').bind(c.req.param('id')).first<Playlist>();
    if (!source) return c.json({ error: 'Không tìm thấy playlist' }, 404);
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 200) return c.json({ error: 'Tên playlist phải có từ 1 đến 200 ký tự' }, 400);
    return c.json(await create(c.env.DB, body.name.trim(), body.withCode === true || (c.get('user' as never) as any).role === 'USER', source, '', (c.get('user' as never) as any).id));
  });

  app.post('/api/playlists/:id/code', requireAdmin, async c => {
    const id = c.req.param('id');
    const playlist = await c.env.DB.prepare('SELECT id FROM playlists WHERE id = ? AND deleted_at IS NULL').bind(id).first();
    if (!playlist) return c.json({ error: 'Không tìm thấy playlist' }, 404);
    for (let attempt = 0; attempt < 20; attempt++) {
      const existing = await c.env.DB.prepare('SELECT code FROM playlist_codes WHERE playlist_id = ?').bind(id).first<{ code: string }>();
      if (existing) return c.json({ success: true, code: existing.code });
      const code = generatePlaylistCode();
      try {
        await c.env.DB.prepare('INSERT INTO playlist_codes (code, playlist_id, created_at) VALUES (?, ?, ?)').bind(code, id, new Date().toISOString()).run();
        await notifyPlaylistPlayers(c.env, id);
        return c.json({ success: true, code });
      } catch (error) {
        if (!String(error).includes('UNIQUE constraint failed: playlist_codes.')) throw error;
      }
    }
    return c.json({ error: 'Chưa tạo được mã, hãy thử lại' }, 409);
  });

  app.delete('/api/playlists/:id', requireAdmin, async c => {
    const result = await c.env.DB.prepare('UPDATE playlists SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').bind(new Date().toISOString(), c.req.param('id')).run();
    if (!result.meta.changes) return c.json({ error: 'Không tìm thấy playlist' }, 404);
    await notifyPlaylistPlayers(c.env, c.req.param('id'));
    return c.json({ success: true });
  });

  app.get('/api/coded/:code/manifest', async c => {
    const code = c.req.param('code').toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) return c.json({ error: 'Mã gồm 4 chữ hoặc số' }, 400);
    const playlist = await c.env.DB.prepare(
      `SELECT p.id, p.is_published FROM playlists p JOIN playlist_codes pc ON pc.playlist_id = p.id WHERE pc.code = ? AND p.deleted_at IS NULL`
    ).bind(code).first<{ id: string; is_published: number }>();
    c.header('Cache-Control', 'no-store');
    if (!playlist) return c.json({ error: 'Mã không hợp lệ hoặc playlist đã bị xóa' }, 404);
    if (!playlist.is_published) return c.json({ error: 'Playlist chưa được xuất bản' }, 409);
    const url = new URL(c.req.url);
    url.pathname = '/api/public/manifest';
    url.search = '';
    url.searchParams.set('playlist', playlist.id);
    const known = c.req.query('known');
    if (known) url.searchParams.set('known', known);
    const response = await app.fetch(new Request(url, { headers: c.req.raw.headers }), c.env);
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store');
    return new Response(response.body, { status: response.status, headers });
  });
}
