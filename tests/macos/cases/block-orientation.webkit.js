try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const nested=file.source='~~~mermaid\nblock\ncolumns 3\nblock:A["A"]\n  columns auto\n  B\nend\nC\n~~~\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);
  const expand=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!expand();i++)await settle();
  expand().click();await settle();
  const viewer=document.querySelector('.markdown-code-viewer');
  const hit=id=>viewer.querySelector('[data-kind=node][data-id="'+id+'"]');
  const point=(el,x=.5,y=.5)=>{
    const r=el.getBoundingClientRect();
    return {clientX:r.left+r.width*x,clientY:r.top+r.height*y};
  };
  const key=(key,metaKey=false)=>hit('B').dispatchEvent(new KeyboardEvent('keydown',{key,metaKey,bubbles:true,cancelable:true}));
  const container=()=>viewer.querySelector('[data-kind=group][data-id=A]');
  const orientation=value=>viewer.querySelector('.block-orientation button[value="'+value+'"]');
  container().dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const horizontal=orientation('horizontal');
  assert(horizontal?.getAttribute('aria-pressed')==='true','单子块默认左右排列');
  horizontal.focus();
  horizontal.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
  assert(document.activeElement===orientation('vertical')&&file.source===nested,'方向键移动焦点，不改源码');
  orientation('vertical').click();
  await settle();await state.queue.drain();
  assert(file.source.includes('%% openmind-vertical A')&&orientation('vertical')?.getAttribute('aria-pressed')==='true','上下排列应保存并保留选中');
  assert(Math.abs(point(container()).clientX-point(hit('B')).clientX)<1&&point(container()).clientY<point(hit('B')).clientY,'标题置顶，子块居中');
  orientation('horizontal').click();
  await settle();await state.queue.drain();
  assert(file.source===nested,'切回左右后恢复源码');
  key('z',true);await settle();await state.queue.drain();
  assert(file.source.includes('%% openmind-vertical A'),'可撤销至上下排列');
  key('z',true);await settle();await state.queue.drain();
  assert(file.source===nested,'撤销排列恢复原图');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 块图子块排列、键盘、保存与撤销'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message+' '+error.stack})}
