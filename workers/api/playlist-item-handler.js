export async function savePlaylistItems(c) {
 const playlistId=c.req.param('id');
 const exists=await c.env.DB.prepare('SELECT id FROM playlists WHERE id=? AND deleted_at IS NULL').bind(playlistId).first();
 if(!exists)return c.json({error:'Không tìm thấy playlist'},404);
 const body=await c.req.json().catch(()=>null),items=body?.items;
 if(!Array.isArray(items)||items.length>300)return c.json({error:'Danh sách video không hợp lệ (tối đa 300 mục).'},400);
 for(const item of items){
  if(!item||typeof item.videoId!=='string'||!item.videoId||
    (item.displayTitle!=null&&(typeof item.displayTitle!=='string'||item.displayTitle.trim().length>200)))return c.json({error:'Tên riêng của video trong playlist tối đa 200 ký tự.'},400);
 }
 const now=new Date().toISOString();
 const statements=[c.env.DB.prepare('DELETE FROM playlist_items WHERE playlist_id=?').bind(playlistId)];
 for(let index=0;index<items.length;index++){
  const item=items[index];
  statements.push(c.env.DB.prepare(`INSERT INTO playlist_items
   (id,playlist_id,video_id,video_version,sort_order,enabled,priority,starts_at,expires_at,expiry_policy,created_at,updated_at,display_title)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind('pi_'+crypto.randomUUID(),playlistId,item.videoId,item.videoVersion||'v1',index,item.enabled?1:0,item.priority||0,item.startsAt||null,item.expiresAt||null,item.expiryPolicy||'IMMEDIATE',now,now,item.displayTitle?.trim()||null));
 }
 statements.push(c.env.DB.prepare('UPDATE playlists SET updated_at=? WHERE id=?').bind(now,playlistId));
 // Replacement is atomic: a failed insert must not erase the previous playlist.
 await c.env.DB.batch(statements);
 return c.json({success:true,count:items.length});
}
