import test from 'node:test';
import assert from 'node:assert/strict';
import {currentType,diagramTemplates} from '../src/markdown/code-viewer.js';
import {parse,render} from '../src/vendor/pele/pele.js';

test('工作台识别事件建模图声明，跳过文档头和注释',()=>{
  assert.equal(currentType('eventmodeling'),'eventmodeling');
  assert.equal(currentType('---\ntitle: 购物车\n---\n%% 示例\n'+diagramTemplates.eventmodeling),'eventmodeling');
  assert.equal(currentType('eventmodeling-other'),'');
});

test('购物车模板按时间连接五张卡片，命令数据独立，事件复用同一字段定义',()=>{
  const source=diagramTemplates.eventmodeling;
  const {boxes,relations,lanes}=parse(source);
  assert.equal(lanes.length,3);
  assert.deepEqual(boxes.map(box=>box.kind),['ui','command','event','command','event']);
  assert.match(boxes[1].data,/price: 20\.4/);
  assert.match(boxes[3].data,/price: 12\.5/);
  assert.match(boxes[2].data,/price: number/);
  assert.equal(boxes[2].data,boxes[4].data);
  assert.deepEqual(relations.map(({source,target})=>[source.id,target.id]),[['01','02'],['02','03'],['03','04'],['04','05']]);
  const {svg}=render(source,{links:false,images:false});
  assert.match(svg,/pele-eventmodeling/);
  assert.equal(svg.match(/class="pele-em-data"/g).length,4);
});
