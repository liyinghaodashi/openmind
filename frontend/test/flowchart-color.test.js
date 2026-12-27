import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,render} from '../src/vendor/pele/pele.js';
import {setNodeColor} from '../src/markdown/flowchart-color.js';
import {removeSwimlaneItem} from '../src/markdown/remove-swimlane-item.js';

test('换色只更新目标填充，保留边框、其他节点和换行',()=>{
  for(const end of ['','\n']){
    const source='flowchart TD\nA{判断} --> AA\nstyle A stroke:red\nstyle AA fill:#ffffff'+end;
    const next=setNodeColor(setNodeColor(source,'A','#ff8985'),'A','#76baff');
    assert.deepEqual(parse(next).nodes.get('A').styles,['stroke:red','fill:#76baff']);
    assert.match(render(next).svg,/fill:#76baff/);
    assert.equal(setNodeColor(next,'A',''),source);
  }
});

test('删除已着色节点时清理颜色声明',()=>{
  const source=setNodeColor('graph LR\nA[测试]\nB[保留]','A','#ff8985');
  assert.equal(removeSwimlaneItem(source,{kind:'node',id:'A'},parse),'graph LR\nB[保留]');
});
