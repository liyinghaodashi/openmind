import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,render} from '../src/vendor/pele/pele.js';
import {createBlockControls} from '../src/markdown/block-controls.js';

for(const header of ['block','block-beta']){
  test(header+' 连续新增节点不自动连线，删除后可重新渲染',()=>{
    let source=header+'\n  columns 3\n';
    let writes=0;
    const controls=createBlockControls(change=>{
      const next=change(source,parse);
      assert.ok(next?.startsWith(header+'\n'));
      assert.match(render(next).svg,/class="pele pele-block"/);
      source=next;
      writes++;
    });
    controls.edit({type:'add'});
    const first=parse(source).root.children[0].id;
    controls.edit({type:'add'});
    assert.equal(writes,2);
    const model=parse(source);
    const second=model.root.children[1].id;
    assert.equal(model.edges.length,0);
    controls.edit({type:'remove',id:first});
    assert.deepEqual(parse(source).root.children.map(n=>n.id),[second]);
    assert.equal(parse(source).edges.length,0);
  });
}
