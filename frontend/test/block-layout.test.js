import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,render} from '../src/vendor/pele/pele.js';
import {editBlock} from '../src/markdown/block-source.js';

function box(svg,id){
  const match=svg.match(new RegExp(`data-id="${id}" transform="translate\\([^,]+,([^)]*)\\)"><rect [^>]*width="([^"]+)" height="([^"]+)"`));
  assert.ok(match,id);
  const [y,width,height]=match.slice(1).map(Number);
  return {y,width,height};
}

test('单列中间的复合块增高时，上下短文字行保持自然高度',()=>{
  const diagram=nodes=>render(`block\ncolumns 1\nA["启动壳"]\nblock:g\ncolumns 1\n${nodes}\nend\nF`);
  const small=diagram('B'),large=diagram('B C D E');
  for(const id of ['A','F'])assert.equal(box(large.svg,id).height,box(small.svg,id).height);
  assert.ok(large.height>small.height);
  assert.equal(box(large.svg,'F').y-box(small.svg,'F').y,large.height-small.height);
});

test('跨列节点与多行文字分别定高，同排矩形对齐且连线起点贴边',()=>{
  const {svg}=render('block-beta\ncolumns 2\nA:2 B C["一\n二\n三"]\nA --> B');
  const [a,b,c]=['A','B','C'].map(id=>box(svg,id));
  assert.ok(a.width>b.width&&a.height<b.height);
  assert.equal(b.height,c.height);
  assert.equal(b.y,c.y);
  assert.equal(Number(svg.match(/class="pele-edge"[^>]*><path d="M[^,]+,([\d.]+)/)[1]),a.y+a.height/2);
});

const wide='block\ncolumns 4\nspace B["B"]:8\nspace:3 A["A"]\nC["新节点"]';
test('新节点拖到 B 下方时保持四列和 B 的实际宽度',()=>{
  const next=editBlock(wide,parse,{type:'sort',id:'C',anchor:'B',side:'below'});
  assert.equal(box(render(next).svg,'B').width,box(render(wide).svg,'B').width);
  assert.equal(parse(next).root.columns,4);
  assert.ok(next.includes('B["B"]:8'));
  assert.equal(box(render(next).svg,'A').y,box(render(next).svg,'C').y);
});

test('跨列节点四向移动、被挤动和交换后保持实际宽度',()=>{
  for(const [id,anchor] of [['B','A'],['A','B'],['C','B'],['C','A'],['B','C']]){
    for(const side of ['above','below','left','right','swap']){
      const next=editBlock(wide,parse,{type:side==='swap'?'swap':'sort',id,anchor,side});
      assert.ok(next,id+side+anchor);
      assert.equal(box(render(next).svg,'B').width,box(render(wide).svg,'B').width,id+side+anchor);
    }
  }
});

test('宽节点向左或向右插入时，被挤开的节点保持原顺序',()=>{
  const src='block\ncolumns 4\nA B C D\nE:3';
  for(const [side,anchor,order] of [['left','D','ABCED'],['right','A','AEBCD']]){
    const next=editBlock(src,parse,{type:'sort',id:'E',anchor,side});
    assert.equal(parse(next).root.children.map(node=>node.id).join(''),order);
  }
});

test('原位排列保留原文，扩列只修正会变宽的声明，不改多行标签',()=>{
  const src='block\ncolumns 3\nA B["说明:8\n第二行"]:8\nC';
  assert.equal(editBlock(src,parse,{type:'sort',id:'B',anchor:'A',side:'right'}),src);
  const next=editBlock(src,parse,{type:'sort',id:'C',anchor:'B',side:'right'});
  assert.ok(next.includes('B["说明:8\n第二行"]:2'));
  assert.equal(box(render(next).svg,'B').width,box(render(src).svg,'B').width);
});

test('不同列数、留白和跨列组合下拖动后，渲染宽度和水平顺序保持稳定',()=>{
  const layouts=['A B C D E F','A:2 B C:4 D E:2 F','space A:8 space:2 B C:3 D E F',
    'A B:12 C D:5 E F','A B C D E F:4','A:3 B:4 C:2 D E:4 F'];
  function bounds(source){
    const nodes=new Map();
    for(const match of render(source).svg.matchAll(/data-id="([A-F])" transform="translate\(([^,]+),([^)]+)\)"><rect [^>]*width="([^"]+)"/g)){
      const [,id,x,y,width]=match;
      nodes.set(id,{x:Number(x),y:Number(y),width:Number(width)});
    }
    assert.equal(nodes.size,6);
    return nodes;
  }
  for(let columns=1;columns<=7;columns++)for(const layout of layouts){
    const source='block\ncolumns '+columns+'\n'+layout;
    const before=bounds(source);
    for(const id of before.keys())for(const anchor of before.keys()){
      if(id===anchor)continue;
      for(const side of ['above','below','left','right','swap']){
        const action={type:side==='swap'?'swap':'sort',id,anchor,side};
        const context=source+' '+id+' '+side+' '+anchor;
        const next=editBlock(source,parse,action);
        assert.ok(next,context);
        const after=bounds(next);
        const a=after.get(id),b=after.get(anchor);
        let last=-Infinity;
        for(const [key,old] of before){
          const current=after.get(key);
          assert.equal(current.width,old.width,context);
          if(key!==id&&old.y===before.get(anchor).y&&['left','right'].includes(side)){
            assert.ok(current.x>last,context);
            last=current.x;
          }
        }
        if(side==='swap'){
          assert.equal(a.y,before.get(anchor).y,context);
          assert.equal(b.y,before.get(id).y,context);
        }else if(side==='above'||side==='below'){
          assert.equal(a.y-b.y,side==='above'?-60:60,context);
        }else{
          assert.equal(a.y,b.y,context);
          assert.equal(a.x<b.x,side==='left',context);
        }
      }
    }
  }
});

test('带标题容器左侧放标题，右侧并排放置新拖入的子块，兼容旧版单子块',()=>{
  const nest=(source,id)=>editBlock(source,parse,{type:'nest',id,anchor:'L2'});
  const created=nest('block\ncolumns 1\nL2 B["框架基础层"] C','B');
  for(const source of [created,'block\ncolumns 1\nblock:L2["L2"]\n  columns 1\n  B["框架基础层"]\nend\nC']){
    const next=nest(source,'C');
    const {svg}=render(next);
    const b=box(svg,'B'),c=box(svg,'C');
    const [,x,y]=svg.match(/class="pele-cluster-label"[^>]* x="([^"]+)" y="([^"]+)"/);
    const center=id=>Number(svg.match(new RegExp('data-id="'+id+'" transform="translate\\(([^,]+),'))[1]);
    assert.ok(Number(x)<center('B')-b.width/2);
    assert.ok(center('B')+b.width/2<center('C')-c.width/2);
    assert.equal(b.y,c.y);
    assert.equal(Number(y),b.y+Number(svg.match(/class="pele-label" x="0" y="([^"]+)"/)[1]));
  }
});

test('子块纵排只改变选中容器，标题居中置顶，横排恢复原文',()=>{
  const source=['block-beta','columns 5','space','block:L3["业务层"]:3','  columns 4',
    '  block:Infra["基础设施"]','    columns auto','    A["api"] B["biz"]','  end',
    '  block:System["系统管理"]','    columns 1','    C D','  end','end','space','A --> B'].join('\r\n');
  const orient=(text,value)=>editBlock(text,parse,{type:'orientation',id:'Infra',value});
  const vertical=orient(source,'vertical');
  assert.equal(vertical,source.replace('    columns auto','    %% openmind-vertical Infra\r\n    columns 1'));
  const {svg}=render(vertical);
  const [x,y,width,tx,ty]=svg.match(/data-id="Infra"><rect x="([^"]+)" y="([^"]+)" width="([^"]+)"[^>]*><text [^>]*x="([^"]+)" y="([^"]+)"/).slice(1).map(Number);
  assert.ok(Math.abs(tx-x-width/2)<.02);
  assert.ok(ty>y&&ty<box(svg,'A').y-box(svg,'A').height/2);
  assert.ok(box(svg,'A').y<box(svg,'B').y);
  assert.equal(parse(vertical).byId.get('System').vertical,undefined);
  assert.equal(orient(vertical,'horizontal'),source);
  assert.equal(box(render(source).svg,'A').y,box(render(source).svg,'B').y);
});

test('单子块纵排后追加节点仍纵排，移出最后一个时清理排列标记',()=>{
  const source='block\nblock:G["组"]\n  A\nend\nB';
  const vertical=editBlock(source,parse,{type:'orientation',id:'G',value:'vertical'});
  const appended=editBlock(vertical,parse,{type:'nest',id:'B',anchor:'G'});
  assert.equal(parse(appended).byId.get('G').vertical,true);
  assert.ok(box(render(appended).svg,'B').y>box(render(appended).svg,'A').y);
  const ungrouped=editBlock(vertical,parse,{type:'ungroup',id:'A'});
  assert.ok(ungrouped&&!ungrouped.includes('openmind-vertical'));
});

test('块图在选中分组内追加节点，保留跨行标签、占位和外层列数',()=>{
  const source='block\ncolumns 5\nspace\nblock:L1["依赖"]:3\n  columns 1\n  B1["dependencies\n（BOM）"]\nend\nspace';
  const add=parentId=>editBlock(source,parse,{type:'add',parentId});
  assert.equal(add('L1'),source.replace('columns 1','columns auto').replace('\nend','\n  B2["新节点"]\nend'));
  assert.equal(add(),source+'\nB2["新节点"]');
  for(const id of ['B1','missing'])assert.equal(add(id),null);
});

test('嵌套竖排分组追加时保留单列及 CRLF',()=>{
  const source=['block-beta','block:G','  block:X["模块"]','    %% openmind-vertical X','    columns 1','    A','  end','end'].join('\r\n');
  assert.equal(editBlock(source,parse,{type:'add',parentId:'X'}),source.replace('  end','    B1["新节点"]\r\n  end'));
});
