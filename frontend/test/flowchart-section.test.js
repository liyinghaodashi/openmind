import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,render} from '../src/vendor/pele/pele.js';
import {createSection,moveToSection} from '../src/markdown/flowchart-section.js';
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
