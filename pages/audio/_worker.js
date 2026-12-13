// Reconstructed Pages proxy: static assets stay on Pages; audio API/media use the Worker.
const audioOrigin = 'https://media-player-audio.heroit8x.workers.dev';
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/') || url.pathname.startsWith('/bgm-media/')) {
      const upstream = new URL(url.pathname + url.search, audioOrigin);
      return fetch(new Request(upstream, request));
    }
    return env.ASSETS.fetch(request);
  }
};
