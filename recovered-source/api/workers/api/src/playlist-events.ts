import type { Hono } from 'hono';
import type { Env } from './types';

const sharedTag = 'shared';
const playlistTag = (id: string) => `playlist:${id}`;

export class PlaylistEvents {
  constructor(private readonly state: DurableObjectState) {
    this.state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method === 'POST') {
      const { playlistId } = await request.json<{ playlistId: string }>();
      const sockets = [...this.state.getWebSockets(playlistTag(playlistId)), ...this.state.getWebSockets(sharedTag)];
      for (const socket of sockets) {
        try {
          socket.send('refresh');
        } catch (error) {
          console.warn('Could not notify a playlist subscriber', error);
        }
      }
      return new Response(null, { status: 204 });
    }

    const tag = new URL(request.url).searchParams.get('tag')!;
    const pair = new WebSocketPair();
    this.state.acceptWebSocket(pair[1], [tag]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  webSocketClose(socket: WebSocket, code: number, reason: string) {
    if (code === 1006 || socket.readyState === WebSocket.CLOSED) return;
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1015].includes(code)) socket.close(code, reason);
    else socket.close();
  }
}

export function registerPlaylistEvents(app: Hono<{ Bindings: Env }>) {
  app.get('/api/public/playlist-events', async c => {
    if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') return c.body(null, 426);
    const namespace = c.env.PLAYLIST_EVENTS;
    if (!namespace) return c.body(null, 503);

    const code = c.req.query('code');
    const playlist = c.req.query('playlist');
    const device = c.req.query('device');
    let tag = sharedTag;
    if (code || playlist || device) {
      if (code && !/^[A-Z0-9]{4}$/.test(code)) return c.body(null, 400);
      const sql = code
        ? 'SELECT p.id FROM playlists p JOIN playlist_codes pc ON pc.playlist_id = p.id WHERE p.deleted_at IS NULL AND pc.code = ?'
        : playlist
          ? 'SELECT id FROM playlists WHERE deleted_at IS NULL AND id = ?'
          : `SELECT p.id FROM playlists p JOIN devices d ON d.assigned_playlist_id = p.id
             JOIN playlist_versions pv ON pv.playlist_id = p.id AND pv.version = p.current_version
             WHERE p.deleted_at IS NULL AND d.id = ?`;
      const row = await c.env.DB.prepare(sql).bind(code || playlist || device).first<{ id: string }>();
      if (!row && (code || playlist)) return c.body(null, 404);
      if (row) tag = playlistTag(row.id);
    }

    const url = new URL('https://playlist-events/subscribe');
    url.searchParams.set('tag', tag);
    return namespace.get(namespace.idFromName('players')).fetch(new Request(url, { headers: c.req.raw.headers }));
  });
}

export async function notifyPlaylistPlayers(env: Env, playlistId: string): Promise<void> {
  const namespace = env.PLAYLIST_EVENTS;
  if (!namespace) return;
  try {
    const response = await namespace.get(namespace.idFromName('players')).fetch('https://playlist-events/refresh', {
      method: 'POST',
      body: JSON.stringify({ playlistId })
    });
    if (!response.ok) console.warn('Playlist notification was not accepted', response.status);
  } catch (error) {
    console.warn('Playlist notification could not be delivered', error);
  }
}
