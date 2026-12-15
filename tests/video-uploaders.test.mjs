import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {withVideoUploaders} from '../workers/api/video-uploaders.js';

test('video uploader names join by account ID, preserve metadata and handle missing accounts',async()=>{
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',compatibilityDate:'2024-09-23',d1Databases:['DB']}));
 try{
  const db=await mf.getD1Database('DB');
  await db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT); CREATE TABLE videos (id TEXT PRIMARY KEY, title TEXT, uploaded_by TEXT);');
  await db.prepare('INSERT INTO users VALUES (?,?)').bind('u1','Uploader <one>').run();
  const rows=Array.from({length:103},(_,i)=>({id:'v'+i,title:'Video '+i,uploaded_by:i===1?'missing':i===2?null:'u1'}));
  await db.batch(rows.map(row=>db.prepare('INSERT INTO videos VALUES (?,?,?)').bind(row.id,row.title,row.uploaded_by)));
  const base={fetch:async()=>Response.json({videos:rows,total:103},{headers:{'Access-Control-Allow-Origin':'https://admin.test','X-Existing':'kept'}})};
  const response=await withVideoUploaders(base).fetch(new Request('https://api.test/api/videos?page=1'),{DB:db});
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),'https://admin.test');assert.equal(response.headers.get('X-Existing'),'kept');
  const data=await response.json();assert.equal(data.total,103);assert.equal(data.videos.length,103);
  assert.equal(data.videos[0].uploaded_by_username,'Uploader <one>');assert.equal(data.videos[102].uploaded_by_username,'Uploader <one>');
  assert.equal(data.videos[1].uploaded_by_username,null);assert.equal(data.videos[2].uploaded_by_username,null);
  assert.deepEqual(data.videos.map(({uploaded_by_username,...video})=>video),rows);
 }finally{await mf.dispose();}
});
test('unauthorized responses and non-list routes remain unchanged',async()=>{
 for(const [method,path,status]of [['GET','/api/videos',401],['GET','/api/videos',403],['GET','/api/videos/v1/stream',206],['POST','/api/videos',201]]){
  const response=new Response('original',{status});
  const result=await withVideoUploaders({fetch:async()=>response}).fetch(new Request('https://api.test'+path,{method}),{get DB(){throw Error('Must not query uploader metadata');}});
  assert.equal(result,response);assert.equal(await result.text(),'original');
 }
 const empty=await withVideoUploaders({fetch:async()=>Response.json({videos:[]})}).fetch(new Request('https://api.test/api/videos'),{});
 assert.deepEqual(await empty.json(),{videos:[]});
});
