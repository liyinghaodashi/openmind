import test from 'node:test';
import assert from 'node:assert/strict';
import {currentType,diagramTemplates} from '../src/markdown/code-viewer.js';
import {blankEventIds,editEventModel,eventLayout} from '../src/markdown/event-model.js';
import {parse,render} from '../src/vendor/pele/pele.js';

test('工作台识别事件建模图声明，跳过文档头和注释',()=>{
  assert.equal(currentType('eventmodeling'),'eventmodeling');
  assert.equal(currentType('---\ntitle: 购物车\n---\n%% 示例\n'+diagramTemplates.eventmodeling),'eventmodeling');
  assert.equal(currentType('eventmodeling-other'),'');
});

test('默认三条空泳道，新增及删除第一张卡片不会丢失泳道',()=>{
  const source=diagramTemplates.eventmodeling;
  assert.equal(parse(source).boxes.length,0);
  for(const [kind,label] of Object.entries({ui:'UI',processor:'UI',command:'Command',readmodel:'Command',event:'Events'})){
    const next=editEventModel(source,parse,{kind,entity:'Order'});
    const removed=editEventModel(next,parse,{id:'01',remove:true});
    assert.equal(removed,source);
    for(const text of [source,next,removed]){
      const layout=eventLayout(text,parse);
      assert.deepEqual(layout.lanes.map(lane=>lane.label),['UI','Command','Events']);
      if(text===next)assert.equal(layout.boxes[0].lane.label,label);
      const {svg}=render(layout);
      assert.equal(svg.match(/pele-em-lane/g).length,3);
      assert.equal((svg.match(/class="pele-node /g)??[]).length,text===next?1:0);
      assert.doesNotMatch(svg,/class="pele-edge"/);
    }
  }
});

test('已有双泳道图保留原有布局',()=>{
  const source='eventmodeling\n%% openmind-lanes command event';
  const next=editEventModel(source,parse,{kind:'event',entity:'Created'});
  assert.deepEqual(eventLayout(next,parse).lanes.map(lane=>lane.label),['命令/读模型','事件']);
});

test('兼容旧版未命名事件，命名一个时保留另一个空白事件',()=>{
  const source='eventmodeling\ntimeframe 01 event _01 %% openmind-empty\ntimeframe 02 event _02 %% openmind-empty';
  const {boxes,relations}=parse(source);
  assert.deepEqual(boxes.map(box=>[box.kind,box.data]),[['event',undefined],['event',undefined]]);
  assert.equal(relations.length,0);
  assert.deepEqual([...blankEventIds(source)],['01','02']);
  const next=editEventModel(source,parse,{id:'01',kind:'event',entity:'Created'});
  assert.deepEqual([...blankEventIds(next)],['02']);
  assert.equal(parse(next).boxes[0].entity,'Created');
  assert.equal(blankEventIds('eventmodeling\ntimeframe 01 event _01').size,0);
});

const cart=`eventmodeling

timeframe 01 ui CartUI
timeframe 02 command AddItem [[AddItem01]]
timeframe 03 event ItemAdded [[ItemAdded]]
timeframe 04 command AddItem [[AddItem02]]
timeframe 05 event ItemAdded [[ItemAdded]]

data AddItem01 {
  description: 'john'
  image: 'avatar_john'
  price: 20.4
}

data AddItem02 {
  description: 'jack'
  image: 'avatar_jack'
  price: 12.5
}

data ItemAdded {
  description: string
  image: string
  price: number
}`;
test('购物车示例按时间连接五张卡片，命令数据独立，事件复用同一字段定义',()=>{
  const source=cart;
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
