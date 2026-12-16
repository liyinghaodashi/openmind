try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const original=file.source='~~~mermaid\nblock\ncolumns 3\nA B C\n~~~\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);
  const expand=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!expand();i++)await settle();
  expand().click();await settle();
  const viewer=document.querySelector('.markdown-code-viewer');
  const hit=id=>viewer.querySelector('[data-kind=node][data-id="'+id+'"]');
  const preview=()=>viewer.querySelector('.markdown-block-drop');
  const point=(el,x=.5,y=.5)=>{
    const r=el.getBoundingClientRect();
    return {clientX:r.left+r.width*x,clientY:r.top+r.height*y};
  };
  hit('B').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  await settle();
  function send(type,coords){
    const node=hit('B');
    node.setPointerCapture=()=>{};
    node.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:3,isPrimary:true,...coords}));
  }
  const begin=()=>send('pointerdown',point(hit('B')));
  const key=(key,metaKey=false)=>hit('B').dispatchEvent(new KeyboardEvent('keydown',{key,metaKey,bubbles:true,cancelable:true}));
  begin();
  send('pointermove',point(hit('C'),.05,.5));
  assert(!preview(),'B 已经在 C 左侧，原位不应产生预览');
  for(const [side,x,y] of [['above',.5,.05],['left',.05,.5],['right',.95,.5],['below',.5,.95],['nest',.5,.5]]){
    send('pointermove',point(hit(side==='left'?'A':'C'),x,y));
    assert(preview()?.dataset.side===side,'预览方向错误 '+side);
    assert(markdown.currentSource()===original,'预览不能写回');
  }
  assert(!viewer.querySelector('.panning'),'拖动节点不能平移画布');
  key('Escape');
  assert(!preview()&&hit('B')&&markdown.currentSource()===original,'Esc 只取消拖动');
  begin();
  send('pointermove',point(hit('A')));
  send('pointerup',{clientX:0,clientY:0});
  assert(!preview()&&markdown.currentSource()===original,'无效区域松手不能写回');
  begin();
  send('pointermove',point(hit('A')));
  send('pointerup',point(hit('A')));
  await settle();await state.queue.drain();
  assert(file.source.includes('block:A["A"]\n  columns auto\n  B\nend')&&!hit('A')&&!preview(),'中心落下时 A 成为 B 的父容器');
  const group=viewer.querySelector('[data-kind=group][data-id=A]');
  const at=(el,x,y)=>{
    const {clientX,clientY}=point(el,x,y);
    return document.elementFromPoint(clientX,clientY);
  };
  assert(group&&at(group,.12,.5)===group&&at(group,.5,.06)===group,'标题和外框留白均应命中父容器');
  const click=el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  click(group);
  assert(group.getAttribute('aria-pressed')==='true'&&hit('B').getAttribute('aria-pressed')==='false','选中容器时取消子块选中');
  assert(viewer.querySelector('.markdown-mermaid-panel').textContent.includes('A · 1 个子块')&&!viewer.querySelector('.markdown-block-leave'),'选中容器后不能残留子块操作');
  click(group);
  assert(!viewer.querySelector('foreignObject')&&at(hit('B'),.5,.5)===hit('B'),'重复点击外框不能遮挡子块');
  click(hit('B'));
  assert(group.getAttribute('aria-pressed')==='false'&&hit('B').getAttribute('aria-pressed')==='true','点击子块仅选中子块');
  group.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  assert(group.getAttribute('aria-pressed')==='true','键盘应能选中父容器');
  viewer.querySelector('.markdown-diagram-viewport').click();
  assert(group.getAttribute('aria-pressed')==='false'&&viewer.querySelector('.markdown-mermaid-panel').clientWidth>0,'画布空白取消容器选中并保留抽屉');
  click(hit('B'));
  key('z',true);await settle();await state.queue.drain();
  assert(file.source===original,'一次撤销恢复原图');
  begin();
  send('pointermove',point(hit('A')));
  send('pointerup',point(hit('A')));
  await settle();await state.queue.drain();
  viewer.querySelector('.markdown-block-leave').click();
  await settle();await state.queue.drain();
  assert(hit('A')&&hit('B')&&!file.source.includes('block:A'),'移出最后一个子节点时恢复父节点');
  key('z',true);await settle();await state.queue.drain();
  key('z',true);await settle();await state.queue.drain();
  assert(file.source===original,'移出与嵌套均可撤销');
  begin();
  send('pointermove',point(hit('A'),.5,.95));
  const drop=point(preview());
  send('pointermove',drop);
  send('pointerup',drop);
  await settle();await state.queue.drain();
  assert(point(hit('B')).clientY>point(hit('A')).clientY&&point(hit('B')).clientX===point(hit('A')).clientX,'在虚线框松手后 B 应在 A 下方');
  assert(file.source.includes('space')&&!file.source.includes('block:'),'保留空位，不分组');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 块图拖拽预览、取消、嵌套、撤销与插入'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message+' '+error.stack})}
