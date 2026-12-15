import fs from 'node:fs/promises';
import {build} from 'esbuild';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export async function buildApi(){
 const root=path.dirname(fileURLToPath(import.meta.url)),dir=path.join(root,'workers/api');
 let source=await fs.readFile(path.join(dir,'index.js'),'utf8');
 const replace=(before,after,count=1)=>{if(source.split(before).length!==count+1)throw Error('Recovered API anchor changed: '+before.slice(0,70));source=source.split(before).join(after);};
 const patchStart=source.indexOf('app.patch("/api/videos/:id",');
 const patchEnd=source.indexOf('app.delete("/api/videos/:id",',patchStart);
 if(patchStart<0||patchEnd<patchStart)throw Error('Missing original rename route');
 source=source.slice(0,patchStart)+'app.patch("/api/videos/:id", requireUser, c=>c.json({error:"Tên video gốc không được thay đổi. Hãy đổi tên riêng trong playlist."},405));\n'+source.slice(patchEnd);
 const start=source.indexOf('app.put("/api/playlists/:id/items",');
 const end=source.indexOf('app.post("/api/playlists/:id/publish",',start);
 if(start<0||end<start)throw Error('Missing playlist item route');
 source=source.slice(0,start)+'app.put("/api/playlists/:id/items", requireUser, savePlaylistItems);\n'+source.slice(end);
 replace('pi.*, v.title as video_title,','pi.*, COALESCE(NULLIF(pi.display_title,\'\'),v.title) as video_title, v.title as original_video_title,');
 replace('pi.*, v.title,','pi.*, COALESCE(NULLIF(pi.display_title,\'\'),v.title) AS title,',2);
 replace('sort_order, enabled, priority, starts_at, expires_at, expiry_policy, created_at, updated_at)\n           SELECT','sort_order, enabled, priority, starts_at, expires_at, expiry_policy, display_title, created_at, updated_at)\n           SELECT');
 replace('sort_order, enabled, priority, starts_at, expires_at, expiry_policy, ?, ? FROM playlist_items','sort_order, enabled, priority, starts_at, expires_at, expiry_policy, display_title, ?, ? FROM playlist_items');
 source=source.replace(/\/\/# sourceMappingURL=index\.js\.map\s*$/,'');
 await fs.mkdir(path.join(dir,'generated'),{recursive:true});
 await build({stdin:{contents:'import {savePlaylistItems} from "./playlist-item-handler.js";\n'+source,resolveDir:dir,sourcefile:'recovered-api-with-playlist-titles.js'},bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:path.join(dir,'generated/base.js'),sourcemap:true});
}
