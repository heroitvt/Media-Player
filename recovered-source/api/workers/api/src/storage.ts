import { Hono } from 'hono';
import type { Env } from './types';
import { requireUser } from './access';

export async function measureBucket(bucket: R2Bucket) {
  let bytes = 0;
  let files = 0;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({limit:1000,cursor});
    for (const object of page.objects) { bytes += object.size; files++; }
    cursor = page.truncated ? page.cursor : undefined;
  } while(cursor);
  return {bytes,files};
}
export function registerStorage(app: Hono<{Bindings:Env}>) {
  app.get('/api/storage',requireUser,async c => {
    const [video,audio] = await Promise.all([measureBucket(c.env.VIDEO_BUCKET),measureBucket(c.env.AUDIO_BUCKET)]);
    const usedBytes = video.bytes + audio.bytes;
    const referenceBytes = 10 * 1024 * 1024 * 1024;
    c.header('Cache-Control','no-store');
    return c.json({usedBytes,videoBytes:video.bytes,audioBytes:audio.bytes,referenceBytes,remainingBytes:Math.max(0,referenceBytes-usedBytes)});
  });
}
