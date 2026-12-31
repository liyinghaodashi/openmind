import test from 'node:test';
import assert from 'node:assert/strict';
import {createOutline} from '../src/outline/controller.js';

test('原文大纲按标题位置跳转，同名标题互不干扰，正文仍走原有定位',()=>{
  const rows=[];
  globalThis.document={
    createDocumentFragment:()=>({childNodes:rows,append:row=>rows.push(row)}),
    createElement:()=>({dataset:{},classList:{toggle(){}},setAttribute(key,value){this[key]=value},removeAttribute(key){delete this[key]}})
  };
  globalThis.Node={ELEMENT_NODE:1,TEXT_NODE:3};
  const block=(tag,childNodes)=>({
    nodeType:1,
    tagName:tag,
    childNodes,
    matches:selector=>selector.split(',').some(s=>s.trim().toLowerCase()===tag.toLowerCase()),
    getAttribute:()=>null,
    classList:{contains:()=>false}
  });
  const headings=['a','b'].map(id=>({id,level:2,label:'重复',element:block('H2',[{nodeType:3,data:'重复',length:2}])}));
  const editable=block('DIV',headings.map(h=>h.element));
  for(const heading of headings){
    heading.element.parentElement=editable;
  }
  headings[0].element.nextElementSibling=headings[1].element;
  const source={value:'## 重复\n\n## 重复\n\n',scrollHeight:100,clientHeight:200,
    focus(){this.focused=true},setSelectionRange(start,end){this.range=[start,end]}};
  const markdown={editable,headings:()=>headings,focusHeading(id){this.target=id;return true}};
  const state={snapshot:{path:'test.md'},sourceOpen:true};
  const outline={replaceChildren(){},querySelectorAll:()=>rows};
  createOutline({state,map:{},markdown,$:id=>id==='source-editor'?source:outline}).render();
  rows[1].onclick();
  assert.equal(state.sourceOpen,true);
  assert.equal(markdown.target,undefined);
  assert.equal(source.focused,true);
  assert.deepEqual(source.range,[7,7]);
  assert.equal(rows[1]['aria-current'],'true');
  rows[0].onclick();
  assert.deepEqual(source.range,[0,0]);
  assert.equal(rows[1]['aria-current'],undefined);
  state.sourceOpen=false;
  rows[1].onclick();
  assert.equal(markdown.target,'b');
});
