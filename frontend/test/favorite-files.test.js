import test from 'node:test';
import assert from 'node:assert/strict';
import {createFavoriteFiles} from '../src/workspace/favorite-files.js';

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
