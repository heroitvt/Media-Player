import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadAudio} from '../pages/admin/public/audio-upload.js';
function fixture(options={}){
 const xhr={upload:{},open(){},setRequestHeader(){},send(){},abort(){this.onabort();}};
 const events=[];
 const promise=uploadAudio({url:'https://audio.test/upload',token:'test',file:new File(['music'],'music.mp3'),createXHR:()=>xhr,onProgress:event=>events.push(event),...options});
 return{xhr,events,promise};
}
test('upload reports bytes and waits for storage confirmation after 100% sent',async()=>{
 const {xhr,events,promise}=fixture();let settled=false;promise.finally(()=>settled=true);
 xhr.upload.onprogress({loaded:2,total:5,lengthComputable:true});
 assert.deepEqual(events[0],{phase:'uploading',loaded:2,total:5});
 xhr.upload.onload();await Promise.resolve();assert.equal(settled,false);assert.equal(events[1].phase,'processing');
 xhr.status=201;xhr.responseText=JSON.stringify({track:{id:'file',src:'/bgm-media/file.mp3'}});xhr.onload();
 assert.equal((await promise).track.id,'file');
});
test('upload failures, invalid replies and cancellation release the request',async()=>{
 for(const kind of ['network','http','invalid','cancel','timeout']){
  const controller=new AbortController(),{xhr,promise}=fixture({signal:controller.signal});
  const rejected=assert.rejects(promise);
  if(kind==='network')xhr.onerror();
  if(kind==='http'){xhr.status=413;xhr.responseText='{"error":"File quá lớn"}';xhr.onload();}
  if(kind==='invalid'){xhr.status=201;xhr.responseText='<!doctype html>';xhr.onload();}
  if(kind==='cancel')controller.abort();
  if(kind==='timeout')xhr.ontimeout();
  await rejected;
 }
});
test('a stalled upload stops instead of leaving the UI busy forever',async()=>{
 const {promise}=fixture({stallTimeoutMs:15});await assert.rejects(promise,/Không có tiến triển/);
});
