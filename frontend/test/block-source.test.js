import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,render} from '../src/vendor/pele/pele.js';
import {editBlock} from '../src/markdown/block-source.js';

const edit=(source,action)=>editBlock(source,parse,action);

test('同列嵌套保留多行文字、目标跨列、样式与连线',()=>{
  const original='block-beta\n  columns 3\n  A["启动壳\n说明"] B("服务"):2 C\n  A -- "调用" --> C\n  style A fill:#fff\n';
  const next=edit(original,{type:'stack',id:'A',anchor:'B'});
  const model=parse(next),group=model.root.children[0];
  assert.equal(group.columns,1);
  assert.equal(group.widthInColumns,2);
  assert.deepEqual(group.children.map(n=>n.id),['B','A']);
  assert.equal(model.byId.get('A').label,'启动壳\n说明');
  assert.deepEqual(model.edges,parse(original).edges);
  assert.ok(next.endsWith('  style A fill:#fff\n'));
  assert.match(render(next).svg,/pele-cluster/);
  const joined=edit(next,{type:'stack',id:'C',anchor:'B'});
  assert.deepEqual(parse(joined).root.children[0].children.map(n=>n.id),['B','C','A']);
});

test('多列复合块内部新建单列，拒绝自身与无效目标',()=>{
  const src='block\r\nblock:column1\r\n  columns 2\r\n  A B\r\nend\r\nC\r\n';
  const next=edit(src,{type:'stack',id:'C',anchor:'B'});
  assert.deepEqual(parse(next).byId.get('column2').children.map(n=>n.id),['B','C']);
  assert.ok(!next.replaceAll('\r\n','').includes('\n'));
  for(const anchor of ['C','missing'])assert.equal(edit(src,{type:'stack',id:'C',anchor}),null);
});
const source='block-beta\n  columns 4\n  A["B"]  B("甲 乙"):2 C\n  A -- "条件" --> B\n  B --> C\n  A --> C\n';

test('同一行精确修改名称、形状和跨列，保留周边源码',()=>{
  assert.equal(edit(source,{type:'rename',id:'B',label:'新 名称'}),source.replace('甲 乙','新 名称'));
  assert.equal(edit(source,{type:'shape',id:'B',shape:'circle'}),source.replace('("甲 乙")','(("甲 乙"))'));
  assert.equal(edit(source,{type:'span',id:'B',value:1}),source.replace(':2',''));
  assert.equal(edit(source,{type:'span',id:'C',value:2}),source.replace(' C\n',' C:2\n'));
});

test('删除节点时仅删除关联连线，保留其他节点和边',()=>{
  assert.equal(edit(source,{type:'remove',id:'B'}),'block-beta\n  columns 4\n  A["B"]  C\n  A --> C\n');
  assert.equal(edit('block\nA',{type:'remove',id:'A'}),'block\n  columns auto');
});

test('新增顶层节点不会复用嵌套 ID，保留换行格式',()=>{
  const original='block-beta\r\n  block:group\r\n    B1\r\n  end\r\n';
  for(const shape of ['square','round','diamond','circle']){
    const next=edit(original,{type:'add',shape});
    assert.ok(next.startsWith(original+'  B2')&&next.endsWith('\r\n'));
    assert.equal(parse(next).blocks.at(-1).type,shape);
  }
  assert.equal(parse(edit('block-beta',{type:'add'})).blocks.length,1);
});

test('只修改全图列数，保留内部列数',()=>{
  const original='block\nblock:group\n  columns 2\n  A B\nend';
  const next=edit(original,{type:'columns',value:3});
  assert.equal(next,original.replace('block\n','block\n  columns 3\n'));
  assert.equal(edit(next,{type:'columns',value:'auto'}),next.replace('columns 3','columns auto'));
});

test('拒绝歧义声明、嵌套节点、样式引用和无效输入',()=>{
  for(const body of ['A A','block:group\nA\nend','A B\nstyle A fill:#fff','A --> B']){
    assert.equal(edit('block-beta\n'+body,{type:'remove',id:'A'}),null);
  }
  for(const action of [{type:'rename',id:'B',label:'"] X["'},{type:'span',id:'A',value:0},{type:'columns',value:-2},{type:'shape',id:'C',shape:'fake'}])assert.equal(edit(source,action),null);
});
