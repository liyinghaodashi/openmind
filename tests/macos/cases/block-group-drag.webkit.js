try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const group='block:column1\n  columns 1\n  B1["A"]\n  B2["B"]\nend';
  const original=file.source='~~~mermaid\nblock\ncolumns 3\n'+group+'\nB3["新节点"]\n~~~\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);
  const expand=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!expand();i++)await settle();
  expand().click();await settle();
  const viewer=document.querySelector('.markdown-code-viewer');
  const hit=id=>viewer.querySelector('[data-kind=node][data-id="'+id+'"]');
  const rect=id=>hit(id).getBoundingClientRect();
  hit('B3').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  await settle();
  function send(type,clientX,clientY){
    const node=hit('B3');
    node.setPointerCapture=()=>{};
    node.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:3,isPrimary:true,clientX,clientY}));
  }
  for(const side of ['above','left','nest','below']){
    if(side==='below')viewer.querySelector('.markdown-diagram-zoom [aria-label="放大"]').click();
    const a=rect('B1'),c=rect('B3'),x=a.left+a.width/2,y=c.top+c.height/2;
    const px=side==='left'?a.left-65:x;
    const py=side==='above'?c.top-28:side==='below'?c.bottom+53:y;
    send('pointerdown',c.left+c.width/2,y);
    send('pointermove',px,py);
    const preview=viewer.querySelector('.markdown-block-drop');
    assert(preview?.dataset.side===side,'分组旁缺少预览 '+side);
    assert(markdown.currentSource()===original,'预览期间不改原文');
    const {height,left,top}=preview.getBoundingClientRect();
    send('pointerup',px,py);
    await settle();await state.queue.drain();
    const first=rect('B1'),last=rect('B2'),moved=rect('B3');
    assert(Math.abs(left-moved.left)<1&&Math.abs(top-moved.top)<1,side+' 分组预览与落位位置不一致');
    assert(Math.abs(height-moved.height)<1,side+' 预览高度 '+height+'，落位高度 '+moved.height);
    if(side==='nest'){
      assert(file.source.includes(group.replace('\nend','\n  B3["新节点"]\nend'))&&first.bottom<last.top&&last.bottom<moved.top,'拖入分组中心应追加子节点');
    }else assert(file.source.includes(group)&&first.bottom<last.top,'保留组内节点和顺序');
    if(side==='above'||side==='below'){
      assert(Math.abs(moved.left+moved.width/2-first.left-first.width/2)<1,'与分组水平居中对齐');
      assert(side==='above'?moved.bottom<first.top:moved.top>last.bottom,'分组上下插入 '+side);
    }else if(side==='left'){
      assert(moved.right<first.left,'移至整组左侧');
      assert(file.source.includes('columns 4'),'左插扩列');
    }
    assert(!viewer.querySelector('.markdown-block-drop,.block-drop-target'),'松手清理预览');
    hit('B3').dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));
    await settle();await state.queue.drain();
    assert(file.source===original,'可一次撤销 '+side);
  }
  viewer.querySelector('[aria-label^="收起代码块"]').click();
  await openDocument('根.md');
  file.source='~~~mermaid\nblock\ncolumns 2\nblock:L3["L3"]\n  columns auto\n  API["业务A-api"]\nend\nB3["业务A-biz"]\n~~~\n';
  await openDocument(path);
  for(let i=0;i<60&&!expand();i++)await settle();
  expand().click();await settle();
  hit('B3').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  await settle();
  const source=rect('B3'),target=viewer.querySelector('[data-kind=group][data-id=L3]').getBoundingClientRect();
  const x=target.left+target.width/2,y=target.top+target.height/2;
  send('pointerdown',source.left+source.width/2,source.top+source.height/2);
  send('pointermove',x,y);
  await viewer.querySelector('.markdown-block-preview img').decode();await settle();
  const ghost=viewer.querySelector('.markdown-block-drop').getBoundingClientRect();
  send('pointerup',x,y);
  await settle();await state.queue.drain();
  assert(ghost.left>rect('API').right&&Math.abs(ghost.left-rect('B3').left)<1&&Math.abs(ghost.top-rect('B3').top)<1,'业务A-biz 应预览在 L3 内业务A-api 的右侧');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 分组周围拖拽与保留组内节点'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
