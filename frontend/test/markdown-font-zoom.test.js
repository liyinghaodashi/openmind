import test from 'node:test';
import assert from 'node:assert/strict';
import {bindMarkdownZoom} from '../src/markdown/font-zoom.js';

function setup(){
  let keydown,compact=false,blocked=false;
  const label={hidden:true},styles=new Map();
  const page={
    ownerDocument:{addEventListener(type,handler){keydown=handler}},
    style:{setProperty:(key,value)=>styles.set(key,value)},
    toggleAttribute(){},querySelector:()=>null
  };
  const sync=bindMarkdownZoom(page,label,{compact:()=>compact,blocked:()=>blocked});
  function press(key,options={}){
    let handled=false;
    keydown({key,metaKey:true,preventDefault(){handled=true},stopPropagation(){},...options});
    return handled;
  }
  return {press,label,styles,page,enterCompact(){compact=true;sync()},block(){blocked=true}};
}

test('MD 正文支持两种加号按法，持续放大无上限，复位隐藏提示',()=>{
  const {press,label,styles,enterCompact}=setup();
  press('=');
  assert.equal(label.textContent,'17px');
  for(let i=0;i<100;i++)press('+',{shiftKey:true});
  assert.equal(styles.get('--md-font-size'),'117px');
  assert.equal(label.hidden,false);
  press('-');
  enterCompact();
  assert.equal(label.textContent,'115px');
  press('0');
  assert.equal(label.hidden,true);
  assert.equal(styles.get('--md-font-size'),'');
  press('-');
  assert.equal(label.textContent,'14px');
  press('=');
  assert.equal(label.hidden,true);
});

test('正文隐藏、输入法组合、其他快捷键和弹窗不触发字号调整',()=>{
  const {press,page,block,label}=setup();
  for(const options of [{metaKey:false},{ctrlKey:true},{altKey:true},{isComposing:true},{defaultPrevented:true}]){
    assert.equal(press('=',options),false);
  }
  assert.equal(press('1'),false);
  page.hidden=true;
  assert.equal(press('+'),false);
  page.hidden=false;
  block();
  assert.equal(press('+'),false);
  assert.equal(label.hidden,true);
});
