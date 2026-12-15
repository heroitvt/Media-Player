import fs from 'node:fs/promises';
import {buildAdminShell} from './admin-shell.mjs';
import {buildApi} from './build-api.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
await import('./assets.mjs');
await buildApi();
const account='dc2d17eb72d3156c8324b3e26a14efaa';
for(const site of ['admin','audio','video','player']){
 const source=path.join(root,'pages',site,'public');
 const output=path.join(root,'pages',site,'dist');
 // Recreate only generated directories after checking they stay inside production.
 if(!output.startsWith(root+path.sep)||path.basename(output)!=='dist')throw Error('Unsafe output path');
 await fs.rm(output,{recursive:true,force:true});
 await fs.cp(source,output,{recursive:true});
 if(site==='admin')await buildAdminShell(output);
 if(site==='audio')for(const file of ['_worker.js','_routes.json'])await fs.copyFile(path.join(root,'pages/audio',file),path.join(output,file));
}
const workerAssets=path.join(root,'workers/audio/public');
if(!workerAssets.startsWith(root+path.sep))throw Error('Unsafe assets path');
await fs.rm(workerAssets,{recursive:true,force:true});
await fs.cp(path.join(root,'pages/audio/public'),workerAssets,{recursive:true});
console.log(`Built production assets for account ${account}. No upload performed.`);
