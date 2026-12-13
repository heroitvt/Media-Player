import fs from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import crypto from 'node:crypto';
const root=path.dirname(fileURLToPath(import.meta.url));
const manifest=JSON.parse(await fs.readFile(path.join(root,'assets.manifest.json'),'utf8'));
async function digest(file){const sha=crypto.createHash('sha256');for await(const chunk of createReadStream(file))sha.update(chunk);return sha.digest('hex');}
let cursor=0;
async function worker(){while(cursor<manifest.files.length){
 const asset=manifest.files[cursor++],file=path.resolve(root,'pages/audio/public',asset.path);
 const base=path.join(root,'pages/audio/public')+path.sep;
 if(!file.startsWith(base))throw Error('Unsafe static asset path');
 const existing=await fs.stat(file).catch(()=>null);
 if(existing?.size===asset.bytes&&await digest(file)===asset.sha256)continue;
 await fs.mkdir(path.dirname(file),{recursive:true});
 const response=await fetch(asset.url,{signal:AbortSignal.timeout(300000)});
 if(!response.ok)throw Error(`Asset download ${response.status}: ${asset.path}`);
 await pipeline(Readable.fromWeb(response.body),createWriteStream(file+'.partial'));
 if((await fs.stat(file+'.partial')).size!==asset.bytes||await digest(file+'.partial')!==asset.sha256)throw Error('Static asset checksum mismatch: '+asset.path);
 await fs.rename(file+'.partial',file);console.log('Restored static asset '+asset.path);
}}
await Promise.all([worker(),worker(),worker(),worker()]);
console.log(`Verified ${manifest.files.length} default audio files from pinned audiostream commit.`);
