import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,render} from '../src/vendor/pele/pele.js';
import {removeSection} from '../src/markdown/flowchart-section.js';
import {setNodeColor} from '../src/markdown/flowchart-color.js';
import {removeSwimlaneItem} from '../src/markdown/remove-swimlane-item.js';

test('换色只更新目标边框，保留填充、其他节点和换行',()=>{
  for(const end of ['','\n']){
    const source='flowchart TD\nA{判断} --> AA\nstyle A fill:#ff8985\nstyle AA fill:#ffffff'+end;
    const next=setNodeColor(setNodeColor(source,'A','#ff8985'),'A','#76baff');
    assert.deepEqual(parse(next).nodes.get('A').styles,['fill:#ff8985','stroke:#76baff']);
    const svg=render(next).svg;
    assert.match(svg,/stroke:#76baff/);
    assert.match(svg,/fill:#ff8985/);
    assert.doesNotMatch(svg,/fill:#76baff/);
    assert.equal(setNodeColor(next,'A',''),source);
  }
});

test('删除已着色节点时清理颜色声明',()=>{
  const source=setNodeColor('graph LR\nA[测试]\nB[保留]','A','#ff8985');
  assert.equal(removeSwimlaneItem(source,{kind:'node',id:'A'},parse),'graph LR\nB[保留]');
});

test('删除着色分区清理两种样式，保留子节点及其边框',()=>{
  const source='flowchart TD\nsubgraph G[分区]\nA --> B\nend\nstyle A stroke:#ff8985';
  const border=setNodeColor(source,'G','#3085ffa6');
  const both=setNodeColor(border,'G','#30b54a1a','fill');
  assert.equal(setNodeColor(both,'G','','fill'),border);
  assert.equal(removeSection(both,'G',parse),removeSection(source,'G',parse));
});
