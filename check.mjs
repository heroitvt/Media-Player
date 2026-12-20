import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {runWrangler} from './wrangler.mjs';
import {spawnSync} from 'node:child_process';
const root=path.dirname(fileURLToPath(import.meta.url));
process.chdir(root);
await import('./build.mjs');
const adminAssets=await fs.readdir('pages/admin/dist/assets');
for(const file of ['pages/admin/dist/playlist-save.js','pages/admin/dist/audio-upload.js','pages/admin/dist/admin-shell.js','pages/admin/dist/bgm-admin.js','pages/admin/dist/bgm-views.js','pages/admin/dist/playlist-workspace.js','pages/admin/dist/content-workspaces.js',...adminAssets.filter(name=>/^index-admin-.*\.js$/.test(name)).map(name=>'pages/admin/dist/assets/'+name)]){
 const syntax=spawnSync(process.execPath,['--check',file],{cwd:root,stdio:'inherit',windowsHide:true});
 if(syntax.error)throw syntax.error;
 assert.equal(syntax.status,0,'Admin JavaScript syntax failed: '+file);
}
const bgmTests=spawnSync(process.execPath,['--test','tests/bgm.test.mjs','tests/audio-upload.test.mjs','tests/video-uploaders.test.mjs','tests/playlist-titles.test.mjs','tests/admin-ui.test.mjs'],{cwd:root,stdio:'inherit',windowsHide:true});
if(bgmTests.error)throw bgmTests.error;
assert.equal(bgmTests.status,0,'Scheduled BGM tests failed');
const readConfig=async file=>JSON.parse((await fs.readFile(file,'utf8')).replace(/^\s*\/\/.*$/gm,''));
const api=await readConfig('workers/api/wrangler.jsonc'),audio=await readConfig('workers/audio/wrangler.jsonc');
assert.equal(api.d1_databases[0].database_id,'ca40df3f-1d9b-4de0-82f8-229b57fd5fdb');
assert.equal(api.migrations[0].tag,'playlist-events-v1');
assert.equal(api.vars.ADMIN_PASSWORD,undefined);assert.equal(api.vars.JWT_SECRET,undefined);
assert.equal(audio.services[0].service,'lg-video-signage-api');
assert.equal(audio.vars.ADMIN_ORIGIN,'https://vnvc-admin.pages.dev');
assert.equal(audio.vars.AUTH_API,'https://lg-video-signage-api.heroit8x.workers.dev');
assert.ok((await fs.readFile('workers/audio/index.js','utf8')).includes('c.env.AUTH_SERVICE.fetch('));
async function scan(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){
 const file=path.join(dir,entry.name);if(entry.isDirectory())await scan(file);
 else if(/\.(html|js|json|jsonc|css)$/.test(entry.name)){
  const text=await fs.readFile(file,'utf8');
  assert.ok(!/https?:\/\/(?:localhost|127\.0\.0\.1):(?:5173|5174|5175|8787|8788)/.test(text),`Local URL in ${file}`);
  assert.ok(!/LocalTest123!|local-recovery-jwt-secret|local-signage-db|local-audio-ads|local-signage-videos/.test(text),`Local config in ${file}`);
 }
}}
for(const site of ['admin','audio','video','player']){
 const config=await readConfig(`pages/${site}/wrangler.jsonc`);
 assert.equal(config.account_id,undefined,'Pages uses CLOUDFLARE_ACCOUNT_ID, not account_id');
 assert.equal(config.name,`vnvc-${site}`);
 await scan(`pages/${site}/dist`);
}
for(const file of ['workers/api/wrangler.jsonc','workers/audio/wrangler.jsonc']){
 assert.ok(!/00000000-0000|LocalTest123!|local-recovery/.test(await fs.readFile(file,'utf8')));
}
const {default:proxy}=await import('./pages/audio/_worker.js');
const originalFetch=globalThis.fetch;
try{
 let forwarded;
 globalThis.fetch=async request=>{forwarded=request;return new Response('upstream',{status:206,headers:{'Content-Range':'bytes 0-7/8'}});};
 const body='upload-check';
 const response=await proxy.fetch(new Request('https://vnvc-audio.pages.dev/api/admin/upload?check=1',{method:'POST',headers:{Authorization:'Bearer proxy-check'},body}),{});
 assert.equal(forwarded.url,'https://media-player-audio.heroit8x.workers.dev/api/admin/upload?check=1');
 assert.equal(forwarded.method,'POST');assert.equal(forwarded.headers.get('Authorization'),'Bearer proxy-check');assert.equal(await forwarded.text(),body);assert.equal(response.status,206);
 await proxy.fetch(new Request('https://vnvc-audio.pages.dev/media/check.mp3',{headers:{Range:'bytes=0-7'}}),{});
 assert.equal(forwarded.headers.get('Range'),'bytes=0-7');
 await proxy.fetch(new Request('https://vnvc-audio.pages.dev/bgm-media/check.mp3',{headers:{Range:'bytes=0-7'}}),{});
 assert.equal(forwarded.url,'https://media-player-audio.heroit8x.workers.dev/bgm-media/check.mp3');
 const asset=await proxy.fetch(new Request('https://vnvc-audio.pages.dev/index.html'),{ASSETS:{fetch:()=>new Response('static')}});assert.equal(await asset.text(),'static');
}finally{globalThis.fetch=originalFetch;}
for(const worker of ['api','audio']){
 const generated=path.resolve(root,'.checks',worker);
 if(!generated.startsWith(path.join(root,'.checks')+path.sep))throw Error('Unsafe check output path');
 await fs.rm(generated,{recursive:true,force:true});
 runWrangler(['deploy','--dry-run','--config',`workers/${worker}/wrangler.jsonc`,'--outdir',generated]);
}
for(const worker of ['api','audio']){
 const config=worker==='api'?api:audio;
 const map=JSON.parse(await fs.readFile(path.join(root,'.checks',worker,path.basename(config.main)+'.map'),'utf8'));
 assert.ok(map.sourcesContent?.some(source=>typeof source==='string'&&(worker==='api'?source.includes('registerVideoUploads')&&source.includes('app.post("/api/auth/login"'):source.includes("import { Hono } from 'hono'"))),`Original source missing from ${worker} source map`);
}
await fs.writeFile('.checks/verification.json',JSON.stringify({checkedAt:new Date().toISOString(),productionTargets:6,workersDryRun:2,localReferences:false,proxyChecks:true,sourceMaps:true,deployed:false},null,2));
console.log('Production configuration, frontend URLs, Pages proxy and Worker dry-runs passed. Nothing deployed.');
