import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {fileURLToPath} from 'node:url';
import {selectPlaylist} from '../pages/audio/public/bgm-schedule.js';

test('Vietnam Christmas boundaries, fallback, overlaps and disabled playlists', () => {
  const normal = {id:'normal',name:'Thường ngày',enabled:true,priority:0,schedule:null,tracks:[{id:'normal-track',enabled:true}]};
  const christmas = {id:'christmas',name:'Giáng sinh',enabled:true,priority:10,schedule:{startsAt:'2026-12-23T17:00:00.000Z',endsAt:'2026-12-25T17:00:00.000Z'},tracks:[{id:'christmas-track',enabled:true}]};
  const config = {fallbackId:'normal',playlists:[normal,christmas]};
  assert.equal(selectPlaylist(config,Date.parse('2026-12-23T23:59:59+07:00')).id,'normal');
  assert.equal(selectPlaylist(config,Date.parse('2026-12-24T00:00:00+07:00')).id,'christmas');
  assert.equal(selectPlaylist(config,Date.parse('2026-12-25T23:59:59+07:00')).id,'christmas');
  assert.equal(selectPlaylist(config,Date.parse('2026-12-26T00:00:00+07:00')).id,'normal');
  assert.equal(selectPlaylist(config,Date.parse('2026-12-23T16:00:00Z')).nextChangeAt,christmas.schedule.startsAt);
  const overlapping={...christmas,id:'special',priority:20};config.playlists.push(overlapping);
  assert.equal(selectPlaylist(config,Date.parse('2026-12-24T06:00:00Z')).id,'special');
  overlapping.enabled=false;assert.equal(selectPlaylist(config,Date.parse('2026-12-24T06:00:00Z')).id,'christmas');
  christmas.tracks[0].enabled=false;assert.equal(selectPlaylist(config,Date.parse('2026-12-24T06:00:00Z')).id,'normal');
});

test('BGM Worker auth, guarded publication, uploads, ranges and concurrent edits', async () => {
  const root=fileURLToPath(new URL('../workers/audio/',import.meta.url));
  const output=await build({stdin:{contents:"import {withBgm} from './bgm/worker.js'; export default withBgm({fetch(){return new Response('base',{status:404})}});",resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'});
  const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:output.outputFiles[0].text,compatibilityDate:'2026-11-06',bindings:{ADMIN_ORIGIN:'https://admin.test',AUTH_API:'https://auth.test'},r2Buckets:['AUDIO_BUCKET'],serviceBindings:{AUTH_SERVICE:async request=>{
    const auth=request.headers.get('Authorization');
    return auth==='Bearer admin'?Response.json({user:{role:'ADMIN'}}):auth==='Bearer user'?Response.json({user:{role:'USER'}}):new Response(null,{status:401});
  }}}));
  const call=(route,init={})=>mf.dispatchFetch('https://audio.test'+route,init);
  const admin={Authorization:'Bearer admin'};
  const put=(config,version)=>call('/api/admin/bgm',{method:'PUT',headers:{...admin,'Content-Type':'application/json','If-Match':version},body:JSON.stringify(config)});
  try{
    assert.equal((await call('/api/admin/bgm')).status,401);
    assert.equal((await call('/api/admin/bgm',{headers:{Authorization:'Bearer user'}})).status,403);
    const first=await (await call('/api/bgm')).json();
    assert.equal(first.active.id,'everyday');assert.equal(first.active.tracks.length,54);
    const config=structuredClone(first.config);
    assert.equal((await put(config,'"wrong"')).status,409);
    const bad=structuredClone(config);bad.playlists[0].tracks[0].src='https://untrusted.test/audio.mp3';assert.equal((await put(bad,first.version)).status,400);
    const silent=structuredClone(config);silent.playlists[0].tracks.forEach(t=>t.enabled=false);assert.equal((await put(silent,first.version)).status,400);
    const form=new FormData();form.set('file',new File([new Uint8Array([82,73,70,70,0,0,0,0])],'Christmas.wav',{type:'audio/wav'}));
    const multipart=new Request('https://upload.test',{method:'POST',body:form});
    const upload=await call('/api/admin/bgm/upload',{method:'POST',headers:{...admin,'Content-Type':multipart.headers.get('Content-Type')},body:await multipart.arrayBuffer()});assert.equal(upload.status,201);
    const {track}=await upload.json();
    const range=await call(track.src,{headers:{Range:'bytes=0-3'}});assert.equal(range.status,206);assert.equal(range.headers.get('Content-Range'),'bytes 0-3/8');assert.equal(await range.text(),'RIFF');
    const head=await call(track.src,{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.headers.get('Content-Length'),'8');
    config.playlists.push({id:'christmas',name:'Giáng sinh',enabled:true,priority:10,schedule:{startsAt:'2030-12-23T17:00:00Z',endsAt:'2030-12-25T17:00:00Z'},tracks:[track]});
    const saved=await put(config,first.version);assert.equal(saved.status,200);const next=await saved.json();
    assert.equal((await put(config,first.version)).status,409);
    const a=structuredClone(config),b=structuredClone(config);a.playlists[0].name='Normal A';b.playlists[0].name='Normal B';
    const concurrent=await Promise.all([put(a,next.version),put(b,next.version)]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
    const library=await (await call('/api/admin/bgm/library',{headers:admin})).json();assert.equal(library.defaults.length,54);assert.equal(library.files.length,1);
    const remove=(etag,headers=admin)=>call('/api/admin/bgm/files/'+track.id,{method:'DELETE',headers:{...headers,'If-Match':etag}});
    assert.equal((await remove(next.version,{})).status,401);
    assert.equal((await call('/api/admin/bgm/files/default.mp3',{method:'DELETE',headers:admin})).status,400);
    let latest=await (await call('/api/bgm')).json();
    assert.equal((await remove(latest.version)).status,409,'Published tracks cannot be deleted');
    latest.config.playlists=latest.config.playlists.filter(p=>p.id!=='christmas');
    let cleared=await (await put(latest.config,latest.version)).json();
    const race=await Promise.all([remove(cleared.version),put(config,cleared.version)]);
    assert.equal(race.filter(r=>r.status===200).length,1,'Delete and publish cannot both win');
    latest=await (await call('/api/bgm')).json();
    if(latest.config.playlists.some(p=>p.id==='christmas')){
      latest.config.playlists=latest.config.playlists.filter(p=>p.id!=='christmas');
      cleared=await (await put(latest.config,latest.version)).json();
      assert.equal((await remove(cleared.version)).status,200);
    }
    const deleted=await (await call('/api/bgm')).json();
    assert.equal((await call(track.src)).status,404);
    assert.equal((await put(config,deleted.version)).status,400,'Deleted files cannot be republished');
    assert.equal((await (await call('/api/admin/bgm/library',{headers:admin})).json()).files.length,0);
    const options=await call('/api/admin/bgm',{method:'OPTIONS',headers:{Origin:'https://admin.test'}});assert.equal(options.headers.get('Access-Control-Allow-Origin'),'https://admin.test');
    const denied=await call('/api/bgm',{headers:{Origin:'https://other.test'}});assert.equal(denied.headers.get('Access-Control-Allow-Origin'),null);
  }finally{await mf.dispose();}
});
