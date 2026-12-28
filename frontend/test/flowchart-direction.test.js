import test from 'node:test';
import assert from 'node:assert/strict';
import {parse} from '../src/vendor/pele/pele.js';
import {toggleEdgeDirection} from '../src/markdown/swimlane-edge-label.js';
import {removeSwimlaneConnection} from '../src/markdown/remove-swimlane-connection.js';

test('仅切换指定连线，保留标签、线型、链式连线和同端点的其他边',()=>{
  for(const op of ['-->','-.->','==>','--->']){
    const source='flowchart TD\nA --> B\nA '+op+'|"请求"| B --> C\nstyle A stroke:#ff0000';
    const edge=parse(source).edges[1];
    const next=toggleEdgeDirection(source,edge,parse);
    assert.equal(next,source.replace('A '+op+'|','A <'+op+'|'));
    const both=parse(next).edges[1];
    assert.equal(both.type,'double_arrow_point');
    assert.equal(toggleEdgeDirection(next,both,parse),source);
    assert.equal(parse(removeSwimlaneConnection(next,'A','B',parse,both.id)).edges.length,2);
  }
});

test('共享箭头不允许一次修改多条连线',()=>{
  const source='flowchart TD\nA --> B & C';
  assert.equal(toggleEdgeDirection(source,parse(source).edges[0],parse),undefined);
});
