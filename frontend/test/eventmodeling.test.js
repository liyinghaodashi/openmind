import test from 'node:test';
import assert from 'node:assert/strict';
import {currentType,diagramTemplates} from '../src/markdown/code-viewer.js';
import {editEventModel} from '../src/markdown/event-model.js';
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

const cart=diagramTemplates.eventmodeling;
test('独立修改重复事件，其他卡片继续使用原数据',()=>{
  const source=editEventModel(cart,parse,{id:'03',kind:'event',entity:'OrderAdded',data:'价格: 88'});
  const {boxes}=parse(source);
  assert.equal(boxes[2].entity,'OrderAdded');
  assert.equal(boxes[2].data,'价格: 88');
  assert.equal(boxes[4].data,parse(cart).boxes[4].data);
  assert.ok(source.includes('timeframe 05 event ItemAdded [[ItemAdded]]'));
});

test('新增、修改类型、清空字段和删除卡片后仍能渲染',()=>{
  const added=editEventModel(cart,parse,{kind:'processor',entity:'Checkout',data:'name: string'});
  assert.equal(parse(added).boxes.at(-1).id,'06');
  const updated=editEventModel(added,parse,{id:'06',kind:'readmodel',entity:'Order'});
  assert.equal(parse(updated).boxes.at(-1).data,undefined);
  const removed=editEventModel(updated,parse,{id:'06',remove:true});
  assert.deepEqual(parse(removed).boxes,parse(cart).boxes);
  assert.match(render(removed).svg,/pele-eventmodeling/);
});

test('独占数据在帧之前或之后都能更新，保留注释和换行',()=>{
  for(const before of [true,false]){
    const parts=['timeframe 01 command Submit [[Detail]]','data Detail {\r\n  x: string\r\n}'];
    const source='eventmodeling\r\n%% 订单\r\n'+(before?parts.reverse():parts).join('\r\n');
    const next=editEventModel(source,parse,{id:'01',kind:'command',entity:'Buy',data:'x: 1\ny: 2'});
    assert.equal(next,source.replace('Submit','Buy').replace('x: string','x: 1\r\n  y: 2'));
  }
});

test('拒绝非法标识符和无法安全改写的内联语法',()=>{
  assert.throws(()=>editEventModel(cart,parse,{kind:'event',entity:'A B'}),/名称/);
  assert.throws(()=>editEventModel('eventmodeling\ntimeframe 01 ui Cart "购物车"',parse,{id:'01',remove:true}),/原文/);
});
