import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecentFiles} from '../src/workspace/recent-files.js';

test('最近文件跨工作区按完整路径去重，恢复时仅保留最新四项',()=>{
  let data=null;
  const storage=()=>({getItem:()=>data,setItem:(_,value)=>{data=value}});
  const history=createRecentFiles(storage);
  for(const workspaceRoot of ['/a','/b','/c','/d','/b','/e']){
    history.record({workspaceRoot,path:'笔记.md'});
  }
  assert.deepEqual(createRecentFiles(storage).read(),['/e/笔记.md','/b/笔记.md','/d/笔记.md','/c/笔记.md']);
});

test('移动、重命名和删除只更新对应路径及其子项',()=>{
  const history=createRecentFiles(()=>{throw new Error('storage unavailable')});
  for(const path of ['abc/a.md','a/1.mind.md','a/b.md'])history.record({workspaceRoot:'/notes',path});
  history.relocate('/notes','a','docs/a');
  history.relocate('/notes','docs/a/b.md','new.md');
  history.relocate('/notes','docs',null);
  assert.deepEqual(history.read(),['/notes/new.md','/notes/abc/a.md']);
});
