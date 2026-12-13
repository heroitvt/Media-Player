import { Hono } from 'hono';
import type { Env } from './types';
import { requireUser } from './access';
import { computeSha256Hex } from '@signage/shared';

type Upload = { upload_id: string; video_id: string; r2_key: string; user_id: string; title: string; description: string; mime_type: string; status: string };

export function registerVideoUploads(app: Hono<{ Bindings: Env }>) {
  function saveVideo(db: D1Database, videoId: string, key: string, title: string, description: string, mime: string, size: number, checksum: string, userId: string) {
    const now = new Date().toISOString();
    return [
      db.prepare(`INSERT INTO videos (id,title,description,current_version,r2_key,mime_type,size_bytes,duration_seconds,checksum,status,created_at,updated_at,uploaded_by)
        VALUES (?,?,?,'v1',?,?,?,0,?,'ACTIVE',?,?,?)`).bind(videoId,title,description,key,mime,size,checksum,now,now,userId),
      db.prepare(`INSERT INTO video_versions (id,video_id,version,r2_key,size_bytes,duration_seconds,checksum,created_at)
        VALUES (?,?,'v1',?,?,0,?,?)`).bind(`ver_${crypto.randomUUID()}`,videoId,key,size,checksum,now)
    ];
  }

  async function getUpload(c: any, uploadId: string, key: string): Promise<Upload | null> {
    const row = await c.env.DB.prepare('SELECT * FROM video_uploads WHERE upload_id = ? AND r2_key = ?').bind(uploadId, key).first();
    const user = c.get('user');
    if (!row || (row.user_id !== user.id && user.role !== 'ADMIN')) return null;
    return row;
  }

  app.post('/api/videos/upload', requireUser, async c => {
    const form = await c.req.formData();
    const file = form.get('file');
    if (!(file instanceof File) || !file.size) return c.json({error:'Chọn file video MP4'},400);
    const user: any = c.get('user' as never);
    const id = `vid_${crypto.randomUUID()}`;
    const key = `videos/${id}.mp4`;
    const bytes = await file.arrayBuffer();
    const checksum = await computeSha256Hex(bytes);
    const title = String(form.get('title') || file.name).slice(0,200);
    await c.env.VIDEO_BUCKET.put(key,bytes,{httpMetadata:{contentType:'video/mp4'}});
    await c.env.DB.batch(saveVideo(c.env.DB,id,key,title,String(form.get('description') || ''),'video/mp4',file.size,checksum,user.id));
    return c.json({success:true,video:{id,title,r2Key:key,checksum,sizeBytes:file.size}});
  });

  app.post('/api/videos/upload/init', requireUser, async c => {
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.title !== 'string' || !body.title.trim()) return c.json({error:'Thiếu tên video'},400);
    const id = `vid_${crypto.randomUUID()}`;
    const key = `videos/${id}.mp4`;
    const user: any = c.get('user' as never);
    const upload = await c.env.VIDEO_BUCKET.createMultipartUpload(key,{httpMetadata:{contentType:'video/mp4'}});
    try {
      await c.env.DB.prepare('INSERT INTO video_uploads (upload_id,video_id,r2_key,user_id,title,description,mime_type,created_at) VALUES (?,?,?,?,?,?,?,?)').bind(upload.uploadId,id,key,user.id,body.title.trim().slice(0,200),typeof body.description === 'string' ? body.description : '', 'video/mp4',new Date().toISOString()).run();
    } catch (error) { await upload.abort(); throw error; }
    return c.json({videoId:id,uploadId:upload.uploadId,r2Key:key,key});
  });

  app.put('/api/videos/upload/part', requireUser, async c => {
    const uploadId = c.req.header('x-upload-id');
    const key = c.req.header('x-r2-key');
    const part = Number(c.req.header('x-part-number'));
    if (!uploadId || !key || !Number.isInteger(part) || part < 1 || part > 10000) return c.json({error:'Thông tin phần tải lên không hợp lệ'},400);
    const session = await getUpload(c, uploadId, key);
    if (!session || session.status !== 'OPEN') return c.json({error:'Không có quyền với phiên tải lên này'},403);
    const upload = c.env.VIDEO_BUCKET.resumeMultipartUpload(key,uploadId);
    return c.json(await upload.uploadPart(part,await c.req.arrayBuffer()));
  });

  app.post('/api/videos/upload/complete', requireUser, async c => {
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.uploadId !== 'string' || typeof body.key !== 'string') return c.json({error:'Thiếu thông tin phiên tải lên'},400);
    const session = await getUpload(c,body.uploadId,body.key);
    if (!session || session.status === 'ABORTED') return c.json({error:'Không có quyền với phiên tải lên này'},403);
    if (body.videoId !== session.video_id) return c.json({error:'Video không khớp phiên tải lên'},400);
    if (session.status === 'COMPLETE') return c.json({success:true,videoId:session.video_id,r2Key:session.r2_key});
    if (!Array.isArray(body.parts) || !body.parts.length) return c.json({error:'Thiếu các phần video'},400);
    // A successful R2 completion can be retried if saving the DB failed afterward.
    let object = await c.env.VIDEO_BUCKET.head(session.r2_key);
    if (!object) {
      await c.env.VIDEO_BUCKET.resumeMultipartUpload(session.r2_key,session.upload_id).complete(body.parts);
      object = await c.env.VIDEO_BUCKET.head(session.r2_key);
    }
    if (!object) return c.json({error:'Không tìm thấy video hoàn tất'},500);
    const statements = saveVideo(c.env.DB,session.video_id,session.r2_key,session.title,session.description,session.mime_type,object.size,`size:${object.size}`,session.user_id);
    statements.push(c.env.DB.prepare("UPDATE video_uploads SET status = 'COMPLETE' WHERE upload_id = ?").bind(session.upload_id));
    try { await c.env.DB.batch(statements); }
    catch(error) {
      const saved = await c.env.DB.prepare("SELECT status FROM video_uploads WHERE upload_id = ?").bind(session.upload_id).first<{status:string}>();
      if (saved?.status !== 'COMPLETE') throw error;
    }
    return c.json({success:true,videoId:session.video_id,r2Key:session.r2_key});
  });

  app.post('/api/videos/upload/abort', requireUser, async c => {
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.uploadId !== 'string' || typeof body.key !== 'string') return c.json({error:'Thiếu thông tin phiên tải lên'},400);
    const session = await getUpload(c,body.uploadId,body.key);
    if (!session) return c.json({error:'Không có quyền với phiên tải lên này'},403);
    if (session.status !== 'OPEN') return c.json({success:true});
    // A completed object awaiting DB registration must be retried with complete.
    if (await c.env.VIDEO_BUCKET.head(session.r2_key)) return c.json({error:'Video đã hoàn tất trên R2, hãy thử hoàn tất lại'},409);
    await c.env.VIDEO_BUCKET.resumeMultipartUpload(session.r2_key,session.upload_id).abort();
    await c.env.DB.prepare("UPDATE video_uploads SET status = 'ABORTED' WHERE upload_id = ?").bind(session.upload_id).run();
    return c.json({success:true});
  });
}
