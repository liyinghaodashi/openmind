import test from 'node:test';
import assert from 'node:assert/strict';
import {parse} from '../src/vendor/pele/pele.js';
import {editBlockEdge} from '../src/markdown/block-edge.js';

const base='block-beta\n  columns 3\n  A["甲"] B["乙"] C\n';
const edit=(source,action)=>editBlockEdge(source,parse,action);

test('方块图新增连接保留原始节点和换行风格',()=>{
  for(const newline of ['\n','\r\n']){
    const source=base.replaceAll('\n',newline);
    const next=edit(source,{type:'add',start:'A',end:'B'});
    assert.equal(next,source+'A --> B'+newline);
    assert.deepEqual(parse(next).root,parse(source).root);
  }
});

test('同端点重复连线按 Pele ID 修改、清空文字和删除',()=>{
  const source=base+'A --> B\n  A --> B\nB --> C';
  const id=parse(source).edges[1].id;
  const next=edit(source,{type:'label',id,label:'通过'});
  assert.equal(next,base+'A --> B\n  A -- "通过" --> B\nB --> C');
  assert.equal(edit(next,{type:'label',id,label:''}),source);
  assert.equal(edit(next,{type:'remove',id}),base+'A --> B\nB --> C');
});

test('方块图修改连线文字保留线型',()=>{
  for(const op of ['-->','-.->','==>','---']){
    const source=base+`A ${op} B`;
    const edge=parse(source).edges[0];
    const next=edit(source,{type:'label',id:edge.id,label:'结果'});
    assert.ok(next,op);
    assert.deepEqual(parse(next).edges[0],{...edge,label:'结果'});
  }
});

test('保护链式连线、行尾注释和节点声明，拒绝无效请求',()=>{
  for(const line of ['A --> B --> C','A --> B %% 注释','A --> B C']){
    const source=base+line+'\nA --> B';
    const [first,second]=parse(source).edges.filter(edge=>edge.end==='B');
    assert.equal(edit(source,{type:'remove',id:first.id}),null);
    assert.equal(edit(source,{type:'remove',id:second.id}),base+line);
  }
  assert.equal(edit(base,{type:'add',start:'A',end:'Missing'}),null);
  assert.equal(edit(base,{type:'remove',id:'unknown'}),null);
  assert.equal(edit(base+'A --> B',{type:'label',id:'1-A-B',label:'" --> C'}),null);
  assert.equal(edit('flowchart TD\nA --> B',{type:'add',start:'B',end:'A'}),null);
});
