try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const original=file.source='~~~mermaid\ntreeView-beta\n  app/\n    src/\n      api :::highlight icon(file) ## 接口\n    docs/\n  README\n~~~\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw Error(message)};
  await openDocument(path);
  const expand=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!expand();i++)await settle();
  expand().click();
  const viewer=document.querySelector('.markdown-code-viewer');
  const {entry,folder,labelText}=viewer.querySelector('.markdown-tree-editor').elements;
  const hit=index=>viewer.querySelector('[data-kind=tree][data-id="'+index+'"]');
  const select=index=>hit(index).dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const press=(key,extra={})=>!document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra}));
  const name=async value=>{
    labelText.value=value;
    labelText.dispatchEvent(new InputEvent('input',{bubbles:true}));
    await settle();await state.queue.drain();
    assert(document.activeElement===labelText,'自动保存丢失名称焦点');
  };
  function start(key,parent){
    assert(press(key)&&document.activeElement===labelText&&!labelText.value,key+' 未进入新增并聚焦名称');
    assert(folder.value===parent&&!folder.parentElement.hidden,key+' 上级目录错误 '+folder.value);
  }
  select(2);
  assert(!press('Tab',{shiftKey:true})&&!press('Enter',{isComposing:true})&&!press('Enter',{metaKey:true}),'修饰键或输入法触发了新增');
  start('Tab','2');
  assert(press('Escape')&&file.source===original&&labelText.value==='api','取消时不应转换文件');
  assert(document.activeElement===hit(2),'取消空白新增后焦点应返回原节点');
  start('Tab','2');
  await name('client');
  assert(entry.value==='3'&&file.source===original.replace('api :::','api/ :::').replace('## 接口','## 接口\n        client'),'文件转目录或新增子项错误');
  assert(!press('Tab')&&!press('Enter'),'名称框内不应触发新增');
  viewer.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));
  await settle();await state.queue.drain();
  assert(file.source===original,'转换和新增应一次撤销');
  select(1);start('Tab','1');
  await name('lib');
  assert(file.source.includes('## 接口\n      lib\n    docs/'),'目录新增子项位置错误');
  select(1);start('Enter','0');
  await name('test');
  assert(file.source.includes('      lib\n    test\n    docs/'),'同级节点应紧随整个子树');
  select(0);start('Enter','');
  await name('CHANGELOG');
  assert(file.source.includes('    docs/\n  CHANGELOG\n  README'),'顶层同级顺序错误');
  select(2);start('Enter','1');
  await name('config');
  assert(file.source.includes('## 接口\n      config\n      lib'),'文件同级顺序错误');
  markdown.editable.setAttribute('aria-readonly','true');await settle();
  select(0);
  assert(!press('Tab')&&!press('Enter')&&entry.value==='0','只读时不应触发新增');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 目录树 Tab 子节点、Enter 同级节点、自动聚焦、撤销和只读保护'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message+' '+error.stack})}
