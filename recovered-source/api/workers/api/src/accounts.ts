import { Hono } from 'hono';
import type { Env } from './types';
import { requireAdmin } from './access';
import { hashPassword } from './passwords';

export function registerAccounts(app: Hono<{ Bindings: Env }>) {
  app.get('/api/users', requireAdmin, async c => {
    const { results } = await c.env.DB.prepare('SELECT id, username, role, disabled, created_at FROM users ORDER BY role, username').all();
    return c.json({ users: results });
  });
  app.post('/api/users', requireAdmin, async c => {
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.username !== 'string' || !/^[a-zA-Z0-9_.-]{3,50}$/.test(body.username) || typeof body.password !== 'string' || body.password.length < 10 || body.password.length > 200) return c.json({ error: 'Tên đăng nhập 3–50 ký tự chữ/số, mật khẩu 10–200 ký tự' }, 400);
    if (await c.env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(body.username).first()) return c.json({ error: 'Tên đăng nhập đã tồn tại' }, 409);
    const now = new Date().toISOString();
    await c.env.DB.prepare("INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, 'USER', ?, ?)").bind(`usr_${crypto.randomUUID()}`, body.username, await hashPassword(body.password), now, now).run();
    return c.json({ success: true });
  });
  app.patch('/api/users/:id', requireAdmin, async c => {
    const body = await c.req.json().catch(() => ({}));
    const target = await c.env.DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(c.req.param('id')).first<{ id: string; role: string }>();
    if (!target || target.role !== 'USER') return c.json({ error: 'Chỉ áp dụng cho tài khoản User' }, 400);
    if (body.password !== undefined) {
      if (typeof body.password !== 'string' || body.password.length < 10 || body.password.length > 200) return c.json({ error: 'Mật khẩu phải có 10–200 ký tự' }, 400);
      await c.env.DB.prepare('UPDATE users SET password_hash = ?, auth_version = auth_version + 1, updated_at = ? WHERE id = ?').bind(await hashPassword(body.password), new Date().toISOString(), target.id).run();
    } else if (typeof body.disabled === 'boolean') {
      await c.env.DB.prepare('UPDATE users SET disabled = ?, auth_version = auth_version + 1, updated_at = ? WHERE id = ?').bind(body.disabled ? 1 : 0, new Date().toISOString(), target.id).run();
    } else return c.json({ error: 'Thay đổi không hợp lệ' }, 400);
    return c.json({ success: true });
  });
  app.get('/api/playlists/:id/grants', requireAdmin, async c => {
    const playlist = await c.env.DB.prepare('SELECT owner_id FROM playlists WHERE id = ? AND deleted_at IS NULL').bind(c.req.param('id')).first();
    if (!playlist) return c.json({ error: 'Không tìm thấy playlist' }, 404);
    const { results } = await c.env.DB.prepare('SELECT user_id FROM playlist_grants WHERE playlist_id = ?').bind(c.req.param('id')).all();
    return c.json({ ownerId: playlist.owner_id, userIds: results.map(row => row.user_id) });
  });
  app.put('/api/playlists/:id/grants', requireAdmin, async c => {
    const body = await c.req.json().catch(() => ({}));
    if (!Array.isArray(body.userIds) || body.userIds.length > 100 || body.userIds.some((id: unknown) => typeof id !== 'string') || new Set(body.userIds).size !== body.userIds.length) return c.json({ error: 'Danh sách user không hợp lệ' }, 400);
    for (const id of body.userIds) {
      const user = await c.env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'USER'").bind(id).first();
      if (!user) return c.json({ error: 'Có user không tồn tại hoặc đã bị khóa' }, 400);
    }
    const id = c.req.param('id');
    const statements = [c.env.DB.prepare('DELETE FROM playlist_grants WHERE playlist_id = ?').bind(id)];
    for (const userId of body.userIds) statements.push(c.env.DB.prepare('INSERT INTO playlist_grants (playlist_id, user_id) VALUES (?, ?)').bind(id, userId));
    await c.env.DB.batch(statements);
    return c.json({ success: true });
  });
}
