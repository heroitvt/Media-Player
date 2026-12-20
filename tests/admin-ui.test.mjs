import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {mountBgm} from '../pages/admin/public/bgm-admin.js';
import {createPlaylistWorkspace} from '../pages/admin/public/playlist-workspace.js';

// A small DOM boundary for exercising the real editor handlers without a browser,
// network, account or production storage. Layout is checked in the UI preview.
class Element extends EventTarget {
  constructor(tag='div') {super();this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.value='';this.hidden=false;this.disabled=false;this._text='';}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=[];this._text='';this.append(...children);}
  get lastElementChild(){return this.children.at(-1);}
  set textContent(value){this._text=String(value);this.children=[];}
  get textContent(){return this._text+this.children.map(child=>child.textContent??child).join('');}
  setAttribute(key,value){this.attributes[key]=String(value);}
  removeAttribute(key){delete this.attributes[key];}
  getAttribute(key){return this.attributes[key];}
  focus(){this.focused=true;}
  scrollIntoView(){}
  click(){this.dispatchEvent(new Event('click'));this.onclick?.({currentTarget:this,target:this});}
}
const find=(node,predicate)=>{if(!node||typeof node!=='object')return; if(predicate(node))return node;for(const child of node.children||[]) {const result=find(child,predicate);if(result)return result;}};
async function editorFixture() {
  const names=['document','window','location','history','localStorage','fetch','confirm'];
  const previous=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  const html=await fs.readFile(new URL('../pages/admin/public/bgm.html',import.meta.url),'utf8');
  const elements=new Map([...html.matchAll(/<([a-z][\w-]*)\b[^>]*\bid="([^"]+)"[^>]*>/g)].map(match=>{const el=new Element(match[1]);el.hidden=/\bhidden\b/.test(match[0]);return [match[2],el];}));
  const tabs=['playlists','schedule','library'].map(view=>{const el=new Element('button');el.dataset.bgmView=view;return el;});
  const pages=['playlists','playlists','schedule','library'].map(view=>{const el=new Element('section');el.dataset.bgmPage=view;return el;});
  const root={querySelector(selector){if(selector.startsWith('#'))return elements.get(selector.slice(1));return tabs.find(tab=>selector.includes('"'+tab.dataset.bgmView+'"'));},querySelectorAll(selector){return selector==='[data-bgm-view]'?tabs:pages;}};
  elements.get('library-source').value='all';
  const makeTrack=(id,title)=>({id,title,artist:'Nghệ sĩ',src:'/bgm/'+id+'.mp3',enabled:true});
  const track=makeTrack('one','Bài một'),other=makeTrack('two','Bài hai');
  const original={fallbackId:'normal',playlists:[{id:'normal',name:'Thường ngày',priority:0,enabled:true,schedule:null,tracks:[track,other]},{id:'holiday',name:'Ngày lễ',priority:10,enabled:true,schedule:{startsAt:'2026-12-20T01:00:00.000Z',endsAt:'2026-12-25T10:00:00.000Z'},tracks:[structuredClone(track)]}]};
  let saved=structuredClone(original),revision=1,failSave=false;
  const calls=[],window=new EventTarget();window.scrollTo=()=>{};
  const globals={document:{createElement:tag=>new Element(tag)},window,location:{hash:'#bgm/playlists'},history:{replaceState(_a,_b,hash){globals.location.hash=hash;}},localStorage:{getItem:()=> 'test-token'},confirm:()=>true,
    fetch:async(url,options={})=>{
      calls.push({url,options});
      if(url.endsWith('/api/auth/me'))return Response.json({user:{role:'ADMIN'}});
      if(url.includes('/library'))return Response.json({defaults:[track,other],files:[],cursor:null});
      if(options.method==='PUT'){
        if(failSave)return Response.json({error:'Có người vừa cập nhật cấu hình'},{status:409});
        assert.equal(options.headers['If-Match'],'"v'+revision+'"');saved=JSON.parse(options.body);revision++;
      }
      return Response.json({config:saved,version:'"v'+revision+'"',active:{name:'Thường ngày'}});
    }};
  for(const [name,value] of Object.entries(globals))Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
  const dispose=mountBgm(root);
  for(let count=0;count<50&&(elements.get('reload').disabled||elements.get('workspace').hidden);count++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements.get('workspace').hidden,false,'The real editor finishes loading');
  return {elements,tabs,pages,calls,original,get saved(){return saved;},set failSave(value){failSave=value;},dispose(){dispose();for(const [name,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}};
}

test('BGM navigation and selection are read-only; drafts survive view changes and publish as one config',async()=>{
  const fixture=await editorFixture(),{elements,tabs,pages,calls}=fixture;
  try{
    find(elements.get('playlists'),el=>el.getAttribute?.('aria-label')==='Chỉnh sửa bài nhạc: Ngày lễ').click();
    assert.equal(elements.get('playlist-name').value,'Ngày lễ');
    tabs[1].click();tabs[2].click();tabs[0].click();
    assert.equal(elements.get('publish').disabled,true);
    assert.equal(calls.filter(call=>call.options.method).length,0);
    elements.get('playlist-name').value='Ngày lễ đã sửa';elements.get('playlist-name').oninput({target:elements.get('playlist-name')});
    elements.get('starts-at').value='2026-12-21T08:15';elements.get('starts-at').onchange({target:elements.get('starts-at')});
    elements.get('priority').value='20';elements.get('priority').onchange({target:elements.get('priority')});
    tabs[2].click();tabs[1].click();tabs[0].click();
    assert.equal(elements.get('playlist-name').value,'Ngày lễ đã sửa');
    assert.equal(elements.get('publish').disabled,false);
    assert.equal(pages.filter(page=>!page.hidden).every(page=>page.dataset.bgmPage==='playlists'),true);
    await elements.get('publish').onclick();
    const expected=structuredClone(fixture.original);Object.assign(expected.playlists[1],{name:'Ngày lễ đã sửa',priority:20,schedule:{startsAt:'2026-12-21T01:15:00.000Z',endsAt:'2026-12-25T10:00:00.000Z'}});
    assert.deepEqual(fixture.saved,expected,'UI fields preserve the existing full-config payload and UTC+7 conversion');
    assert.equal(calls.filter(call=>call.options.method==='PUT').length,1);
    assert.equal(elements.get('publish').disabled,true);
  }finally{fixture.dispose();}
});

test('BGM edits preserve track order, add/remove semantics and the dirty state after a rejected save',async()=>{
  const fixture=await editorFixture(),{elements,tabs}=fixture;
  try{
    find(elements.get('playlists'),el=>el.getAttribute?.('aria-label')==='Chỉnh sửa bài nhạc: Ngày lễ').click();
    tabs[2].click();find(elements.get('library'),el=>el.tagName==='BUTTON'&&el.textContent==='Thêm').click();
    assert.equal(elements.get('tracks').children.length,2);
    find(elements.get('tracks'),el=>el.getAttribute?.('aria-label')==='Đưa xuống bài 1').click();
    await elements.get('publish').onclick();
    assert.deepEqual(fixture.saved.playlists[1].tracks.map(track=>track.id),['two','one']);
    find(elements.get('tracks'),el=>el.tagName==='BUTTON'&&el.textContent==='Gỡ').click();
    fixture.failSave=true;await elements.get('publish').onclick();
    assert.equal(elements.get('publish').disabled,false,'A conflict keeps the draft available for retry');
    assert.match(elements.get('status').textContent,/Có người vừa cập nhật/);
    assert.equal(elements.get('status').dataset.error,'true');
    assert.equal(elements.get('tracks').children.length,1);
    assert.equal(elements.get('library').children.length,2,'Removing from playlist does not remove library files');
  }finally{fixture.dispose();}
});

test('video tabs reuse the exact editor and callbacks, including when feedback is absent',()=>{
  const state=[],effects=[],deps=[];let cursor=0;
  const React={createElement:(type,props,...children)=>({type,props:{...props,children:children.length===1?children[0]:children}}),Children:{toArray:items=>(Array.isArray(items)?items:[items]).filter(item=>item!==false&&item!=null)},useState(initial){const index=cursor++;if(!(index in state))state[index]=typeof initial==='function'?initial():initial;return [state[index],value=>state[index]=value];},useEffect(run,next){const index=cursor++;if(!deps[index]||next.some((value,i)=>value!==deps[index][i])){deps[index]=next;effects.push(run);}}};
  const h=React.createElement,callback=()=>{throw Error('Navigation must not save or play');};
  const table=h('table',{onSave:callback,onPlay:callback},h('tr',{id:'occurrence-1'}),h('tr',{id:'occurrence-2'}));
  const actions=h('management',{onSave:callback});
  const management=h('div',null,h('h2'),h('select'),actions);
  const editor=h('div',null,h('div',null,h('h3',null,'Playlist'),h('div',null,h('button',{onClick:callback},'Rollback'),h('button',{onClick:callback},'Save'))),h('select'),false,table);
  const Workspace=createPlaylistWorkspace(React),props={children:[management,editor],playlist:{id:'p1'},playlists:[{id:'p1',name:'Playlist'}],onSelect:callback};
  const render=()=>{cursor=0;const tree=Workspace(props);effects.splice(0).forEach(run=>run());return tree;};
  const walk=(value,predicate)=>{if(Array.isArray(value)){for(const item of value){const match=walk(item,predicate);if(match)return match;}}else if(value&&typeof value==='object'){if(predicate(value))return value;return walk(value.props?.children,predicate);}};
  let tree=render();
  walk(tree,el=>el.type==='button'&&el.props.children==='Lịch phát').props.onClick();tree=render();
  assert.match(tree.props.className,/view-schedule/);
  assert.equal(walk(tree,el=>el.type==='table'),table);
  walk(tree,el=>el.type==='button'&&el.props.children==='Thông tin & chia sẻ').props.onClick();tree=render();
  assert.equal(walk(tree,el=>el.type==='management'),actions);
  assert.equal(walk(tree,el=>el.type==='table'),table,'Switching tabs keeps the same editor and repeated occurrences');
});
