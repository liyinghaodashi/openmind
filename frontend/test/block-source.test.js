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

test('拒绝歧义声明、隐式节点和无效输入',()=>{
  for(const body of ['A A','A --> B']){
    assert.equal(edit('block-beta\n'+body,{type:'remove',id:'A'}),null);
  }
  for(const action of [{type:'rename',id:'B',label:'"] X["'},{type:'span',id:'A',value:0},{type:'columns',value:-2},{type:'shape',id:'C',shape:'fake'}])assert.equal(edit(source,action),null);
});

function positions(src){
  const points={};
  for(const match of render(src).svg.matchAll(/data-id="([^"]+)" transform="translate\(([^,]+),([^)]+)\)"/g)){
    points[match[1]]=[Number(match[2]),Number(match[3])];
  }
  return points;
}

test('排序保留原空位，仅顺移目标列中被挡住的节点',()=>{
  const original='block\ncolumns 3\nA B C D E F';
  const next=edit(original,{type:'sort',id:'B',anchor:'A',side:'below'});
  const before=positions(original),after=positions(next);
  for(const id of ['A','C','E','F'])assert.deepEqual(after[id],before[id]);
  assert.deepEqual(after.B,before.D);
  assert.equal(after.D[0],after.A[0]);
  assert.ok(after.D[1]>after.B[1]);
  assert.doesNotMatch(render(next).svg,/pele-cluster/);
});

test('四向排序保留多行文字、跨列、样式与连线',()=>{
  const src='block-beta\r\ncolumns 3\r\nA["标题\r\n说明"]:2 B\r\nA --> B\r\nstyle B fill:#fff\r\n';
  for(const side of ['above','below','left','right']){
    const next=edit(src,{type:'sort',id:'B',anchor:'A',side});
    const {A,B}=positions(next);
    assert.equal(parse(next).byId.get('A').widthInColumns,2);
    assert.ok(next.includes('A["标题\r\n说明"]:2'));
    assert.ok(next.endsWith('A --> B\r\nstyle B fill:#fff\r\n'));
    if(side==='above'||side==='below')assert.equal(B[1]<A[1],side==='above');
    else assert.equal(B[0]<A[0],side==='left');
  }
});

test('两个独立节点排序后可分组、组内排序、移出并解除外框',()=>{
  const move=(src,type,side)=>edit(src,{type,id:'B2',anchor:'B1',side});
  const sorted=move('block\ncolumns 3\nB1["A"] B2["B"]','sort','below');
  const points=positions(sorted);
  assert.equal(points.B1[0],points.B2[0]);
  assert.ok(points.B1[1]<points.B2[1]);
  const grouped=move(sorted,'stack');
  const swapped=move(grouped,'sort','above');
  assert.deepEqual(parse(swapped).byId.get('column1').children.map(n=>n.id),['B2','B1']);
  const flat=move(swapped,'ungroup');
  assert.doesNotMatch(render(flat).svg,/pele-cluster/);
  assert.equal(parse(flat).root.columns,3);
});

test('跨组排序和无效方向不写回，移出成员保留其他组员',()=>{
  const src='block\ncolumns 3\nblock:g\ncolumns 1\nA B C\nend\nD';
  assert.equal(edit(src,{type:'sort',id:'A',anchor:'D',side:'left'}),null);
  assert.equal(edit(src,{type:'sort',id:'A',anchor:'B',side:'other'}),null);
  const next=edit(src,{type:'ungroup',id:'B'});
  assert.deepEqual(parse(next).byId.get('g').children.map(n=>n.id),['A','C']);
  assert.deepEqual(parse(next).root.children.map(n=>n.id),['g','B','D']);
});

test('同层交换保留多行标签、形状、跨列、空位、样式及连线',()=>{
  const src='block-beta\r\ncolumns 4\r\nA["甲\r\n乙"]:2 space B{"判断"}\r\nA --> B\r\nstyle A fill:#fff\r\n';
  const swap=source=>edit(source,{type:'swap',id:'A',anchor:'B'});
  const next=swap(src);
  assert.equal(next,src.replace('A["甲\r\n乙"]:2 space B{"判断"}','B{"判断"} space A["甲\r\n乙"]:2'));
  assert.equal(swap(next),src);
});

test('组内交换不改变层级，拒绝跨组、自身与不存在的目标',()=>{
  const src='block\ncolumns 2\nblock:g\n  columns 1\n  A\n  B\nend\nC';
  const swap=anchor=>edit(src,{type:'swap',id:'B',anchor});
  assert.equal(swap('A'),src.replace('  A\n  B','  B\n  A'));
  for(const id of ['B','C','missing'])assert.equal(swap(id),null);
});

test('拖入节点中心后目标成为父容器，保留标题、跨列、样式和连线，移出时还原',()=>{
  const src='block-beta\r\n  columns 4\r\n  B(("子")):2 A{"父\r\n标题"}:2 C\r\n  style A fill:#fff\r\n  A --> C\r\n';
  const next=edit(src,{type:'nest',id:'B',anchor:'A'});
  const model=parse(next),parent=model.byId.get('A');
  assert.equal(parent.type,'composite');
  assert.equal(parent.label,'父\n标题');
  assert.equal(parent.widthInColumns,2);
  assert.deepEqual(parent.children.map(n=>n.id),['B']);
  assert.equal(model.byId.get('B').type,'circle');
  assert.deepEqual(model.edges,parse(src).edges);
  assert.ok(next.includes('space:2')&&next.includes('style A fill:#fff')&&!next.replaceAll('\r\n','').includes('\n'));
  assert.match(render(next).svg,/class="pele-cluster" data-id="A"/);
  const flat=edit(next,{type:'ungroup',id:'B'});
  assert.equal(parse(flat).byId.get('A').type,'diamond');
  assert.ok(flat.includes('A{"父\r\n标题"}:2')&&flat.includes('B(("子")):2'));
});

test('可继续向已有父容器追加、在内部嵌套，禁止跨级和自身嵌套',()=>{
  const nest=(src,id,anchor)=>edit(src,{type:'nest',id,anchor});
  const first=nest('block\ncolumns 3\nA B C','B','A');
  const next=nest(first,'C','A');
  assert.deepEqual(parse(next).byId.get('A').children.map(n=>n.id),['B','C']);
  const inner=nest(next,'C','B');
  assert.equal(parse(inner).byId.get('B').children[0].id,'C');
  assert.equal(parse(inner).byId.get('A').children[0].id,'B');
  assert.equal(parse(edit(next,{type:'ungroup',id:'C'})).byId.get('A').children[0].id,'B');
  for(const [id,anchor] of [['B','B'],['B','C'],['C','B'],['A','B'],['B','missing']])assert.equal(nest(first,id,anchor),null);
});

test('按 ID 修改多层容器中的同名子块，保留跨列、形状、样式和连线',()=>{
  const src='block-beta\r\ncolumns 1\r\nblock:L3["L3"]\r\n  block:g\r\n    columns 3\r\n    A["module-<biz>-api"] B("module-<biz>-api"):2\r\n  end\r\nend\r\nstyle B fill:#fff\r\nA --> B\r\n';
  const next=edit(src,{type:'rename',id:'B',label:'业务-api'});
  assert.equal(next,src.replace('B("module-<biz>-api")','B("业务-api")'));
  const multiline=edit(next,{type:'rename',id:'B',label:'业务\n接口'});
  assert.equal(multiline,next.replace('业务-api','业务\r\n接口'));
  assert.equal(edit(multiline,{type:'rename',id:'B',label:'业务-api'}),next);
  assert.equal(edit(next,{type:'rename',id:'L3',label:'新标题'}),null);
  const deleted=edit(next,{type:'remove',id:'B'});
  assert.equal(deleted,next.replace(' B("业务-api"):2','').replace('style B fill:#fff\r\nA --> B\r\n',''));
});

test('跨行标签不阻塞顶层删除，嵌套子块支持修改与清理独立引用',()=>{
  const src=['block-beta','columns 5','space','block:L1["依赖"]:3','  A["模块','（BOM）"] B','end','B1["新节点"]','class A,B red','style A fill:#fff','A --> B','B --> B1'].join('\r\n');
  const removed=edit(src,{type:'remove',id:'B1'});
  assert.equal(removed,src.replace('B1["新节点"]\r\n','').replace('\r\nB --> B1',''));
  const shape=edit(src,{type:'shape',id:'A',shape:'circle'});
  const span=edit(shape,{type:'span',id:'A',value:2});
  assert.equal(span,src.replace('["模块\r\n（BOM）"]','(("模块\r\n（BOM）")):2'));
  const deleted=edit(span,{type:'remove',id:'A'});
  assert.equal(deleted,src.replace('A["模块\r\n（BOM）"] ','').replace('class A,B','class B').replace('style A fill:#fff\r\nA --> B\r\n',''));
  assert.match(render(deleted).svg,/pele-cluster/);
});

test('跨层移动保留连线、标签、纵排和空容器，可以移回顶层',()=>{
  const src='block\nblock:G["外"]\n  block:X["内"]\n    %% openmind-vertical X\n    columns 1\n    A\n  end\nend\nblock:Y\n  B["甲\n乙"]:2\nend\nB --> A\nstyle B fill:red\n';
  const move=(text,parentId)=>edit(text,{type:'transfer',id:'B',parentId});
  const next=move(src,'X');
  assert.deepEqual(parse(next).byId.get('X').children.map(n=>n.id),['A','B']);
  assert.ok(next.includes('block:Y\n  columns auto\nend'));
  assert.equal(move(next,'X'),null);
  assert.equal(move(next,'A'),null);
  const top=move(next);
  assert.equal(parse(top).root.children.at(-1).id,'B');
  assert.deepEqual(parse(top).byId.get('B'),parse(src).byId.get('B'));
  assert.deepEqual(parse(top).edges,parse(src).edges);
  assert.equal(parse(move(top,'Y')).byId.get('Y').children[0].id,'B');
});

test('只允许删除空容器，保留父级及注释',()=>{
  const src='block\nblock:G\n  block:X["内"]\n    %% openmind-vertical X\n    columns 1\n    %% 说明\n    A\n  end\nend';
  const remove=(text,id)=>edit(text,{type:'remove',id});
  assert.equal(remove(src,'X'),null);
  const empty=remove(src,'A');
  assert.match(render(empty).svg,/data-id="X"/);
  const outer=remove(empty,'X');
  assert.equal(outer,'block\nblock:G\n  columns auto\n    %% 说明\nend');
  assert.equal(remove(outer,'G'),'block\n  columns auto\n    %% 说明');
});

test('容器整体排序或交换不改子树',()=>{
  const group='block:G["层"]:2\n  block:X\n    A["甲\n乙"] B\n  end\nend';
  const src='block\ncolumns 3\n'+group+'\nC\nA --> C';
  for(const type of ['swap','sort']){
    const next=edit(src,{type,id:'G',anchor:'C',side:'below'});
    assert.ok(next.includes(group));
    assert.deepEqual(parse(next).root.children.filter(n=>n.type!=='space').map(n=>n.id),['C','G']);
    assert.deepEqual(parse(next).edges,parse(src).edges);
  }
});
