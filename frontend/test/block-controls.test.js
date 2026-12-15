import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,render} from '../src/vendor/pele/pele.js';
import {createBlockControls} from '../src/markdown/block-controls.js';

for(const header of ['block','block-beta']){
  test(header+' 从空图新增、Tab 连线、改文字和删除节点均可重新渲染',()=>{
    let source=header+'\n  columns 3\n';
    let writes=0;
    const controls=createBlockControls(change=>{
      const next=change(source,parse);
      assert.ok(next?.startsWith(header+'\n'));
      assert.match(render(next).svg,/class="pele pele-block"/);
      source=next;
      writes++;
    });
    controls.addNode();
    const first=parse(source).root.children[0].id;
    controls.addNode(first);
    assert.equal(writes,2);
    const model=parse(source);
    const second=model.root.children[1].id;
    assert.deepEqual(model.edges.map(e=>[e.start,e.end]),[[first,second]]);
    controls.edge({type:'label',id:model.edges[0].id,label:'通过'});
    assert.equal(parse(source).root.children.length,2);
    assert.equal(parse(source).edges[0].label,'通过');
    controls.edit({type:'remove',id:first});
    assert.deepEqual(parse(source).root.children.map(n=>n.id),[second]);
    assert.equal(parse(source).edges.length,0);
  });
}
