// Shared by the audio Worker and browser. Date boundaries are ISO timestamps;
// the admin editor converts Vietnam time to UTC before publishing.
export function selectPlaylist(config, now = Date.now()) {
  const tracks = playlist => (playlist?.tracks || []).filter(track => track.enabled !== false);
  const fallback = config.playlists.find(playlist => playlist.id === config.fallbackId);
  const candidates = config.playlists.filter(playlist => playlist.id !== config.fallbackId && playlist.enabled && tracks(playlist).length && playlist.schedule && Date.parse(playlist.schedule.startsAt) <= now && now < Date.parse(playlist.schedule.endsAt));
  candidates.sort((a, b) => b.priority - a.priority || Date.parse(b.schedule.startsAt) - Date.parse(a.schedule.startsAt) || a.id.localeCompare(b.id));
  const selected = candidates[0] || fallback;
  const boundaries = config.playlists.filter(playlist => playlist.enabled && playlist.schedule).flatMap(playlist => [Date.parse(playlist.schedule.startsAt), Date.parse(playlist.schedule.endsAt)]).filter(time => time > now);
  return { id: selected?.id || '', name: selected?.name || 'Nhạc thường ngày', tracks: tracks(selected), nextChangeAt: boundaries.length ? new Date(Math.min(...boundaries)).toISOString() : null };
}
