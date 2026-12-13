import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {runWrangler} from './wrangler.mjs';
import {spawnSync} from 'node:child_process';
const target=process.argv[2];
if(!['api','audio','admin','video','player'].includes(target))throw Error('Choose api, audio, admin, video or player.');
const root=path.dirname(fileURLToPath(import.meta.url));
function git(args){const result=spawnSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true});if(result.error||result.status!==0)throw Error('Git verification failed: '+(result.stderr||result.error?.message));return result.stdout.trim();}
const sha=git(['rev-parse','HEAD']);
if(git(['status','--porcelain','--untracked-files=all']))throw Error('Commit and push all code changes before deploying.');
if(git(['branch','--show-current'])!=='main')throw Error('Production deploy requires the main branch.');
const pushed=git(['ls-remote','origin','refs/heads/main']).split(/\s/)[0];
if(pushed!==sha)throw Error('Push this exact commit to origin/main before deploying to Cloudflare.');
console.log('Verified Git-first deployment from '+sha);
await import('./check.mjs');
if(target==='api'||target==='audio')runWrangler(['deploy','--config',`workers/${target}/wrangler.jsonc`,'--message',`Git ${sha}`]);
if(target!=='api')runWrangler(['pages','deploy','dist',`--project-name=vnvc-${target}`,'--branch=main','--commit-hash',sha,'--commit-message',`Git ${sha}`,'--commit-dirty=false'],path.join(root,'pages',target));
