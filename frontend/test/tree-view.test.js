import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,render} from '../src/vendor/pele/pele.js';
import {currentType,diagramTemplates} from '../src/markdown/code-viewer.js';
import {treeRows,editTree} from '../src/markdown/tree-source.js';

const source='treeView-beta\n  my-project/\n    src/\n      App.tsx :::highlight icon(logos:react) ## main component\n      index.js ## entry point\n    .env ## environment variables\n    Dockerfile\n    package.json\n';
const file={nodeType:'file',name:'新增.js'};
test('截图示例保留目录、图标、高亮和说明',()=>{
  assert.equal(currentType('---\ntitle: 目录\n---\n%% test\n'+source),'treeView');
  assert.equal(currentType('treeView-beta2'),'');
  const rows=treeRows(source,parse(source));
  assert.equal(rows.length,7);
  assert.equal(rows[2].parent.node.name,'src');
  const {svg}=render(source);
  for(const token of ['pele-tree-highlight','logos:react','main component','environment variables'])assert.ok(svg.includes(token));
});
test('同名节点按位置修改，保留其余行、注释、文档头和换行',()=>{
  const text='---\ntitle: demo\n---\n%% hi\ntreeView-beta\n  a/\n    index.js\n  b/\n%% comment\n    index.js\n'.replaceAll('\n','\r\n');
  const {next}=editTree(text,parse,{...file,index:3,icon:'logos:react',description:'入口',cssClass:'highlight'});
  assert.equal(next,text.replace(/index.js\r\n$/,'新增.js :::highlight icon(logos:react) ## 入口\r\n'));
});
test('新增使用已有缩进，删除子树保留注释和相邻节点',()=>{
  const text='treeView-beta\n    app/\n        src/\n%% keep\n        README';
  const {next,selected}=editTree(text,parse,{...file,parentIndex:1});
  assert.equal(selected,2);
  assert.equal(next,text.replace('src/','src/\n            新增.js'));
  const removed=editTree(next,parse,{index:1,remove:true});
  assert.equal(removed.selected,0);
  assert.equal(removed.next,text.replace('        src/\n',''));
});
test('空树可新增顶层节点、删除最后一项、再次新增',()=>{
  const empty=diagramTemplates.treeView+'\n';
  assert.equal(empty,'treeView-beta\n');
  const {next}=editTree(empty,parse,{...file,name:'demo',nodeType:'directory'});
  assert.equal(next,empty+'  demo/\n');
  assert.equal(editTree(next,parse,{index:0,remove:true}).next,empty);
  assert.equal(editTree(empty,parse,{...file,name:'a ## b'}).next,empty+'  "a ## b"\n');
});
test('拒绝非法字段、跨行写入和不安全的目录转换',()=>{
  for(const fields of [{name:'  '},{name:'a\nb'},{icon:'bad)'},{cssClass:'a b'},{parentIndex:3},{index:1},{index:77}]){
    assert.throws(()=>editTree(source,parse,{...file,...fields}));
  }
  const box='treeView-beta\napp/\n└── index.js';
  assert.equal(treeRows(box,parse(box)),null);
  assert.throws(()=>editTree(box,parse,{...file,index:1}));
});
test('同级新增紧跟所选子树，保留后续同级节点和注释',()=>{
  const text='treeView-beta\n  a/\n    src/\n      file\n    next\n%% keep\n  b/';
  const nested=editTree(text,parse,{...file,parentIndex:0,afterIndex:1});
  assert.equal(nested.selected,3);
  assert.equal(nested.next,text.replace('    next','    新增.js\n    next'));
  const top=editTree(text,parse,{...file,afterIndex:0});
  assert.equal(top.selected,4);
  assert.equal(top.next,text.replace('%% keep','  新增.js\n%% keep'));
  assert.throws(()=>editTree(text,parse,{...file,afterIndex:1}));
});
test('在文件下新增时一次转为目录并保留已有标记',()=>{
  const result=editTree(source,parse,{...file,parentIndex:2,promoteParent:true});
  assert.equal(result.selected,3);
  assert.equal(result.next,source.replace('App.tsx','App.tsx/').replace('main component\n','main component\n        新增.js\n'));
  assert.throws(()=>editTree(source,parse,{...file,name:'',parentIndex:2,promoteParent:true}));
});
