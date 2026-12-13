import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=path.dirname(fileURLToPath(import.meta.url));
export function runWrangler(args,cwd=root){
 const cli=[path.join(root,'node_modules/wrangler/bin/wrangler.js'),path.join(root,'../local/node_modules/wrangler/bin/wrangler.js')].find(p=>fs.existsSync(p));
 if(!cli)throw Error('Install dependencies with npm ci in production first.');
 const result=spawnSync(process.execPath,[cli,...args],{cwd,stdio:'inherit',windowsHide:true,env:{...process.env,CLOUDFLARE_ACCOUNT_ID:'dc2d17eb72d3156c8324b3e26a14efaa',WRANGLER_SEND_METRICS:'false'}});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('Wrangler failed with exit '+result.status);
}
