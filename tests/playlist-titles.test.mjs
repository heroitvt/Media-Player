import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {saveVideoPlaylist} from '../pages/admin/public/playlist-save.js';
test('playlist titles stay separate across playlists, occurrences, publishing and copies',async()=>{
 const out=await build({entryPoints:['workers/api/entry.js'],bundle:true,write:false,format:'esm',platform:'browser'});
 const secret='isolated-playlist-title-test-secret';
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:out.outputFiles[0].text,compatibilityDate:'2024-09-23',bindings:{JWT_SECRET:secret},d1Databases:['DB']}));
 try{
  const db=await mf.getD1Database('DB'),schema=JSON.parse(await fs.readFile('tests/fixtures/api-schema.json','utf8')).sql;
  for(const sql of schema.split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
  await db.exec(await fs.readFile('migrations/20261215_playlist_item_titles.sql','utf8'));
  const now=new Date().toISOString();
  for(const [id,role]of [['admin','ADMIN'],['other','USER']])await db.prepare('INSERT INTO users (id,username,password_hash,role,created_at,updated_at) VALUES (?,?,?,?,?,?)').bind(id,id,'unused',role,now,now).run();
  for(const id of ['p1','p2'])await db.prepare('INSERT INTO playlists (id,name,owner_id,created_at,updated_at) VALUES (?,?,?,?,?)').bind(id,id,'admin',now,now).run();
  await db.prepare('INSERT INTO videos (id,title,r2_key,checksum,created_at,updated_at,uploaded_by) VALUES (?,?,?,?,?,?,?)').bind('v1','Original video','v1.mp4','checksum',now,now,'admin').run();
  const token=username=>{const h=Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url'),p=Buffer.from(JSON.stringify({username,authVersion:0,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');return h+'.'+p+'.'+crypto.createHmac('sha256',secret).update(h+'.'+p).digest('base64url');};
  const call=(path,method='GET',body,user='admin')=>mf.dispatchFetch('https://api.test'+path,{method,headers:{Authorization:'Bearer '+token(user),'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const item=displayTitle=>({videoId:'v1',enabled:true,displayTitle});
  assert.equal((await call('/api/videos/v1','PATCH',{title:'Wrong global rename'})).status,405);
  assert.equal((await call('/api/playlists/p1/items','PUT',{items:[item('First occurrence'),item('Second occurrence')]})).status,200);
  assert.equal((await call('/api/playlists/p2/items','PUT',{items:[item(null)]})).status,200);
  let detail=await (await call('/api/playlists/p1')).json();
  assert.deepEqual(detail.items.map(i=>i.video_title),['First occurrence','Second occurrence']);
  assert.equal(detail.items[0].original_video_title,'Original video');
  assert.equal((await (await call('/api/playlists/p2')).json()).items[0].video_title,'Original video');
  assert.equal((await call('/api/playlists/p1/items','PUT',{items:[item('x'.repeat(201))]})).status,400);
  assert.equal((await call('/api/playlists/p1/items','PUT',{items:[item('Denied')]},'other')).status,404);
  assert.equal((await call('/api/playlists/p1/items','PUT',{items:[{videoId:'missing',enabled:true,displayTitle:'bad'}]})).status,500);
  detail=await (await call('/api/playlists/p1')).json();assert.equal(detail.items.length,2,'Failed replacement preserves existing items');
  assert.equal((await call('/api/playlists/p1/publish','POST')).status,200);
  const version=await db.prepare('SELECT manifest_json FROM playlist_versions WHERE playlist_id=? ORDER BY version DESC LIMIT 1').bind('p1').first();
  assert.deepEqual(JSON.parse(version.manifest_json).videos.map(v=>v.title),['First occurrence','Second occurrence']);
  const copyResponse=await call('/api/playlists/p1/copy','POST',{name:'Copy'});assert.equal(copyResponse.status,200);
  const copied=await copyResponse.json();
  const copyId=copied.playlistId||copied.playlist?.id||copied.id;
  assert.ok(copyId);assert.deepEqual((await (await call('/api/playlists/'+copyId)).json()).items.map(i=>i.display_title),['First occurrence','Second occurrence']);
  assert.equal((await call('/api/playlists/p1/items','PUT',{items:[item('')]})).status,200);
  assert.equal((await (await call('/api/playlists/p1')).json()).items[0].video_title,'Original video');
  assert.equal((await db.prepare('SELECT title FROM videos WHERE id=?').bind('v1').first()).title,'Original video');
 }finally{await mf.dispose();}
});
test('a failed playlist save never publishes or reports success',async()=>{
 const original=globalThis.fetch,calls=[];
 try{
  globalThis.fetch=async(url,options)=>{calls.push({url,options});return Response.json({error:'Tên không hợp lệ'},{status:400});};
  await assert.rejects(saveVideoPlaylist('https://api.test','test','p1',[{videoId:'v1',displayTitle:'Alias',startsAt:'',expiresAt:''}]),/Tên không hợp lệ/);
  assert.equal(calls.length,1);assert.ok(calls[0].url.endsWith('/items'));
  assert.equal(JSON.parse(calls[0].options.body).items[0].displayTitle,'Alias');
 }finally{globalThis.fetch=original;}
});
