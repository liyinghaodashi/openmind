import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,render} from '../src/vendor/pele/pele.js';
import {createSection,moveToSection,removeSection} from '../src/markdown/flowchart-section.js';
import {flowchartPositions,setArrangement,setPosition} from '../src/markdown/flowchart-position.js';
import {renameSwimlane} from '../src/markdown/swimlane-label.js';

test('新建空分区避开已用编号，可以重命名并保持分区 ID',()=>{
  const source=createSection('flowchart TD\nsection1 --> B\nsubgraph G["分区 2"]\nend',parse);
  assert.match(render(source).svg,/class="pele-cluster" data-id="section3"/);
  const next=renameSwimlane(source,'section3','炼钢模块',parse);
  assert.equal(parse(next).subgraphLookup.get('section3').title,'炼钢模块');
});

test('拖入分区只改变归属，重复拖入无变化，移至另一分区保留原连线',()=>{
  const source=createSection(createSection('flowchart LR\nA[服务] -.->|调用| B',parse),parse);
  const first=moveToSection(source,'A','section1',parse);
  assert.equal(moveToSection(first,'A','section1',parse),first);
  const next=parse(moveToSection(first,'A','section2',parse));
  assert.deepEqual(next.subgraphLookup.get('section1').nodes,[]);
  assert.deepEqual(next.subgraphLookup.get('section2').nodes,['A']);
  assert.deepEqual(next.edges,parse(source).edges);
});

test('移动通过分区内部连线声明的节点，保留同区节点、边顺序和文字',()=>{
  const source=createSection('flowchart TD\nsubgraph old[旧分区]\nA[服务] -->|调用| B\nB --> C\nend',parse);
  const next=parse(moveToSection(source,'A','section1',parse));
  assert.deepEqual(next.subgraphLookup.get('old').nodes.sort(),['B','C']);
  assert.deepEqual(next.subgraphLookup.get('section1').nodes,['A']);
  assert.deepEqual(next.edges,parse(source).edges);
  assert.equal(next.nodes.get('A').text,'服务');
});

test('删除分区保留独立节点、内部连线、跨区连线和其他分区',()=>{
  const source='flowchart TD\nsubgraph G["成材模块"]\n  direction LR\n  A[服务] -.->|调用| B\n  C{判断}\nend\nsubgraph T\nD\nend\nB --> D';
  const before=parse(source),after=parse(removeSection(source,'G',parse));
  assert.deepEqual(after.nodes,before.nodes);
  assert.deepEqual(after.edges,before.edges);
  assert.deepEqual(after.subgraphs,[before.subgraphLookup.get('T')]);
  assert.equal(after.direction,before.direction);
});

test('删除外层分区保留内层分区及方向，删除内层则节点归入外层',()=>{
  const source='flowchart TD\nsubgraph G\nsubgraph S\ndirection LR\nA\nend\nB\nend';
  const outer=parse(removeSection(source,'G',parse));
  assert.deepEqual(outer.subgraphs,[parse(source).subgraphLookup.get('S')]);
  const inner=parse(removeSection(source,'S',parse));
  assert.deepEqual(inner.subgraphLookup.get('G').nodes.sort(),['A','B']);
});

test('可移除空分区，直接连接分区的复杂语法保持原文',()=>{
  assert.equal(removeSection('flowchart TD\nsubgraph G\nend\n','G',parse),'flowchart TD\n');
  assert.equal(removeSection('flowchart TD\nsubgraph G\nA\nend\nG --> B','G',parse),undefined);
});

test('同级分区可围绕共同目标排序，删除参照分区清理排序',()=>{
  const source='flowchart LR\nsubgraph S\nA\nend\nsubgraph T\nB\nend\nA --> C\nB --> C\n';
  const next=setPosition(source,'S','T');
  const positions=flowchartPositions(next,parse(next));
  assert.equal(positions.after.get('S'),'T');
  assert.equal(positions.canPlace('T','S','after'),false);
  assert.equal(positions.canPlace('S','C','after'),false);
  assert.equal(removeSection(next,'T',parse),removeSection(source,'T',parse));
  const linked=source+'A --> B\n';
  assert.equal(flowchartPositions(linked,parse(linked)).canPlace('S','T','after'),false);
});

test('嵌套分区使用父分区方向，不允许跨层排序',()=>{
  const source='flowchart TD\nsubgraph P\ndirection LR\nsubgraph S\nA\nend\nsubgraph T\nB\nend\nend';
  const positions=flowchartPositions(source,parse(source));
  assert.equal(positions.layoutDirection('S'),'LR');
  assert.equal(positions.canPlace('S','T','before'),true);
  assert.equal(positions.canPlace('S','P','after'),false);
});

test('分区排列在跨区入线时生效，不写入布局辅助连线，删除分区后清理设置',()=>{
  for(const outer of ['LR','TD']){
    const source='flowchart '+outer+'\nsubgraph S[服务]\nbiz\napi\nend\nui --> biz\n';
    const vertical=setArrangement(source,'S','TB');
    for(const direction of ['TB','LR']){
      const next=setArrangement(vertical,'S',direction);
      assert.equal(next.match(/openmind-arrange/g).length,1);
      const model=parse(next);
      assert.deepEqual(model.edges,parse(source).edges);
      const positions=flowchartPositions(next,model);
      const {svg}=render(next,{config:{flowchart:{openMindSections:[...positions.arrangements]}}});
      const coords=new Map([...svg.matchAll(/data-id="(biz|api)" transform="translate\(([^,]+),([^)]+)\)"/g)].map(([,id,x,y])=>[id,[Number(x),Number(y)]]));
      const axis=direction==='TB'?1:0;
      assert.ok(coords.get('api')[axis]>coords.get('biz')[axis]);
      assert.equal(coords.get('api')[1-axis],coords.get('biz')[1-axis]);
      assert.equal(svg.match(/class="pele-edge"/g).length,1);
      assert.equal(setArrangement(next,'S',''),source);
      assert.equal(removeSection(next,'S',parse),removeSection(source,'S',parse));
    }
  }
});
