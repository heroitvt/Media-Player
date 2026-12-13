import { verifyJwt } from './auth';

export const playlistAccessSql = '(p.owner_id = ? OR EXISTS (SELECT 1 FROM playlist_grants pg WHERE pg.playlist_id = p.id AND pg.user_id = ?))';

export async function requireUser(c: any, next: any) {
  if (c.get('user')) return next();
  const authorization = c.req.header('Authorization');
  if (!authorization?.startsWith('Bearer ')) return c.json({ error: 'Cần đăng nhập' }, 401);
  const payload = await verifyJwt(authorization.slice(7), c.env.JWT_SECRET || 'fallback_secret_for_local_testing_min_32_chars');
  if (!payload || typeof payload.username !== 'string') return c.json({ error: 'Phiên đăng nhập không hợp lệ' }, 401);
  const user = await c.env.DB.prepare('SELECT id, username, role, disabled, auth_version FROM users WHERE username = ?').bind(payload.username).first();
  if (!user || user.disabled || !['ADMIN', 'USER'].includes(user.role) || (payload.authVersion ?? 0) !== (user.auth_version ?? 0)) return c.json({ error: 'Phiên đăng nhập đã hết hạn hoặc tài khoản đã bị khóa' }, 401);
  c.set('user', { ...user, sub: user.id });
  return next();
}

export async function requireAdmin(c: any, next: any) {
  return requireUser(c, async () => {
    if (c.get('user').role !== 'ADMIN') return c.json({ error: 'Chỉ admin được thực hiện thao tác này' }, 403);
    return next();
  });
}

export async function requirePlaylistAccess(c: any, next: any) {
  return requireUser(c, async () => {
    const match = c.req.path.match(/^\/api\/playlists\/([^/]+)/);
    if (!match) return next();
    const user = c.get('user');
    const sql = 'SELECT p.id FROM playlists p WHERE p.id = ? AND p.deleted_at IS NULL' + (user.role === 'ADMIN' ? '' : ' AND ' + playlistAccessSql);
    const query = c.env.DB.prepare(sql);
    const playlist = await (user.role === 'ADMIN' ? query.bind(decodeURIComponent(match[1])) : query.bind(decodeURIComponent(match[1]), user.id, user.id)).first();
    if (!playlist) return c.json({ error: 'Playlist không tồn tại hoặc bạn không có quyền quản lý' }, 404);
    return next();
  });
}
