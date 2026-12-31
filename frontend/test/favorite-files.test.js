import test from 'node:test';
import assert from 'node:assert/strict';
import {bindFavoriteFiles,createFavoriteFiles} from '../src/workspace/favorite-files.js';
import {createWorkspaceMenu} from '../src/workspace/menu.js';

function testStorage(){
  const data=new Map([['openmind.recentFiles','["/old.md"]']]);
  return ()=>({getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)});
}

test('收藏与最近记录独立，跨目录同名文件按收藏顺序持久保存且不限四项',()=>{
  const storage=testStorage();
  const favorites=createFavoriteFiles(storage);
  assert.deepEqual(favorites.read(),[]);
  const paths=Array.from({length:50},(_,index)=>'/notes/'+index+'/文档.md');
  paths.forEach(path=>favorites.toggle(path));
  assert.deepEqual(createFavoriteFiles(storage).read(),paths);
});

test('菜单切换和星号取消共享收藏记录，重复取消不会重新收藏',()=>{
  const storage=testStorage();
  const favorites=createFavoriteFiles(storage);
  favorites.toggle('/a.md');
  favorites.toggle('/b.mind.md');
  assert.ok(favorites.has('/a.md'));
  favorites.toggle('/a.md');
  assert.equal(favorites.has('/a.md'),false);
  favorites.remove('/b.mind.md');
  favorites.remove('/b.mind.md');
  assert.deepEqual(createFavoriteFiles(storage).read(),[]);
});

test('移动、重命名和删除只更新对应路径及其子项',()=>{
  const favorites=createFavoriteFiles(()=>{throw new Error('storage unavailable')});
  for(const path of ['abc/a.md','a/1.mind.md','a/b.md'])favorites.toggle('/notes/'+path);
  favorites.relocate('/notes','a','docs/a');
  favorites.relocate('/notes','docs/a/b.md','new.md');
  favorites.relocate('/notes','docs',null);
  assert.deepEqual(favorites.read(),['/notes/abc/a.md','/notes/new.md']);
});

test('手动排序按完整路径保存，重新载入后新增收藏追加在末尾',()=>{
  const storage=testStorage();
  const favorites=createFavoriteFiles(storage);
  const paths=['/a/同名.md','/b/同名.md','/c.mind.md'];
  paths.forEach(path=>favorites.toggle(path));
  favorites.reorder([paths[2],paths[1],paths[0]]);
  const restored=createFavoriteFiles(storage);
  restored.toggle('/d.md');
  assert.deepEqual(restored.read(),[paths[2],paths[1],paths[0],'/d.md']);
});

test('过期或重复的排序不能覆盖当前收藏',()=>{
  const favorites=createFavoriteFiles(testStorage());
  favorites.toggle('/a.md');
  favorites.toggle('/b.md');
  for(const paths of [['/a.md'],['/a.md','/a.md'],['/a.md','/c.md']])favorites.reorder(paths);
  assert.deepEqual(favorites.read(),['/a.md','/b.md']);
});

test('工作台只恢复自动收起的收藏，保留期间的手动选择',async t=>{
  globalThis.window=new EventTarget();
  globalThis.document=new EventTarget();
  t.after(()=>{delete globalThis.window;delete globalThis.document});
  let expanded,focusCount=0;
  const toggle={parentElement:new EventTarget(),focus(){focusCount++},setAttribute(_,value){expanded=value}};
  const list=Object.assign(new EventTarget(),{hidden:true,children:[],contains:()=>false,replaceChildren(){}});
  const menu=Object.assign(new EventTarget(),{querySelector:()=>({})});
  const {syncViewer}=bindFavoriteFiles({toggle,list,menu,star:{},favorites:createFavoriteFiles(testStorage()),current:()=>null});
  syncViewer(true);
  syncViewer(false);
  assert.equal(list.hidden,true);
  await toggle.onclick({detail:0});
  syncViewer(true);
  assert.equal(list.hidden,true);
  assert.equal(expanded,'false');
  syncViewer(true);
  syncViewer(false);
  assert.equal(list.hidden,false);
  assert.equal(expanded,'true');
  assert.equal(focusCount,1);
  syncViewer(true);
  await toggle.onclick({detail:0});
  syncViewer(true);
  assert.equal(list.hidden,false);
  await toggle.onclick({detail:0});
  syncViewer(false);
  assert.equal(list.hidden,true);
});

test('快捷文件夹列表内容未变但当前工作区切换时，刷新应更新当前选中项',async t=>{
  function element(tag){
    const classes=new Set();
    const attrs=new Map();
    const node=Object.assign(new EventTarget(),{
      tagName:tag.toUpperCase(),dataset:{},style:{},children:[],childNodes:[],hidden:false,
      classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)},
      setAttribute:(k,v)=>attrs.set(k,String(v)),
      getAttribute:k=>attrs.get(k)??null,
      append(...items){this.children.push(...items);this.childNodes.push(...items)},
      replaceChildren(fragment){
        const items=fragment.children||[fragment];
        this.children=[...items];this.childNodes=[...items];
      },
      contains:()=>false,focus(){},querySelector:()=>null,querySelectorAll:()=>[]
    });
    return node;
  }
  const elements=new Map([
    ['recent-workspaces',element('div')],
    ['workspace-context-menu',element('div')],
    ['remove-recent-workspace',element('button')],
    ['workspace-menu',element('div')],
    ['choose-workspace',element('button')],
    ['add-workspace',element('button')],
    ['workspace-picker',element('div')]
  ]);
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{
    createElement:tag=>element(tag),
    createDocumentFragment:()=>({children:[],append(...items){this.children.push(...items)}}),
    activeElement:null
  });
  t.after(()=>{delete globalThis.window;delete globalThis.document});

  const workspaces=[
    {id:'w1',name:'项目A',root:'/tmp/a',order:1},
    {id:'w2',name:'项目B',root:'/tmp/b',order:2}
  ];
  let currentWorkspace=workspaces[0];
  const menu=createWorkspaceMenu({
    $:id=>elements.get(id),
    preview:false,
    call:async method=>method==='RecentWorkspaces'?workspaces.map(w=>({...w})):null,
    getWorkspace:()=>currentWorkspace,
    isNavigating:()=>false,
    onWorkspaceRefresh:()=>{},
    chooseWorkspace:()=>{},
    closeFileMenu:()=>{},
    toast:()=>{},
    errorText:e=>String(e)
  });

  await menu.refresh();
  const rows1=elements.get('recent-workspaces').children;
  assert.equal(rows1[0].classList.contains('current'),true);
  assert.equal(rows1[1].classList.contains('current'),false);

  currentWorkspace=workspaces[1];
  await menu.refresh();
  const rows2=elements.get('recent-workspaces').children;
  assert.equal(rows2[0].classList.contains('current'),false);
  assert.equal(rows2[1].classList.contains('current'),true);
});
