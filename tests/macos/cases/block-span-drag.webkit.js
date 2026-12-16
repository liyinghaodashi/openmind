try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const original=file.source='~~~mermaid\nblock\ncolumns 4\nspace B["B"]:8\nspace:3 A["A"]\nC["新节点"]\n~~~\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);
  const expand=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!expand();i++)await settle();
  expand().click();await settle();
  const viewer=document.querySelector('.markdown-code-viewer');
  const hit=id=>viewer.querySelector('[data-kind=node][data-id="'+id+'"]');
  const rect=id=>hit(id).getBoundingClientRect();
  const preview=()=>viewer.querySelector('.markdown-block-drop');
  const close=(a,b)=>Math.abs(a-b)<1;
  const key=(id,key,metaKey=false)=>hit(id).dispatchEvent(new KeyboardEvent('keydown',{key,metaKey,bubbles:true,cancelable:true}));
  function send(id,type,x,y){
    const node=hit(id);
    node.setPointerCapture=()=>{};
    node.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:3,isPrimary:true,clientX:x,clientY:y}));
  }
  for(const [id,anchor,side] of [['C','B','below'],['C','B','nest'],['C','B','right'],['C','B','above'],['C','B','left'],['B','A','nest'],['B','A','below']]){
    if(hit(id).getAttribute('aria-pressed')!=='true')hit(id).dispatchEvent(new MouseEvent('click',{bubbles:true}));
    await settle();
    const before=rect('B'),source=rect(id),target=rect(anchor);
    const x=target.left+target.width*(side==='left'?.05:side==='right'?.95:.5);
    const y=target.top+target.height*(side==='above'?.05:side==='below'?.95:.5);
    const start=()=>send(id,'pointerdown',source.left+source.width/2,source.top+source.height/2);
    start();
    send(id,'pointermove',x,y);
    assert(preview()?.dataset.side===side,id+side+anchor+' 缺少预览');
    const picture=viewer.querySelector('.markdown-block-preview img');
    await picture.decode();await settle();
    assert(getComputedStyle(picture.parentElement).opacity==='1'&&getComputedStyle(viewer.querySelector('.markdown-diagram-layer')).opacity==='0','预览期间只能显示新布局');
    const ghost=preview().getBoundingClientRect();
    assert(markdown.currentSource()===original,'预览不能写入文档');
    send(id,'pointerup',x,y);
    await settle();await state.queue.drain();
    const moved=rect(id);
    if(side==='nest')assert(!hit(anchor)&&file.source.includes('block:'+anchor+'["'+anchor+'"]'),'目标转为带标题的容器');
    else assert(close(rect('B').width,before.width),side+' 导致 B 宽度变化');
    assert(!viewer.querySelector('.markdown-block-preview')&&getComputedStyle(viewer.querySelector('.markdown-diagram-layer')).opacity==='1','松手后恢复工作台图层');
    assert(close(moved.left,ghost.left)&&close(moved.top,ghost.top),side+' 预览与落位坐标不一致');
    assert(close(moved.width,ghost.width)&&close(moved.height,ghost.height),side+' 预览与落位尺寸不一致');
    if(side==='below'&&id==='C'){
      assert(file.source.includes('columns 4')&&file.source.includes('B["B"]:8'),'保留原列数和声明');
      assert(close(moved.left,rect('B').left)&&close(moved.top,rect('A').top),'新节点应在 B 左端下方，与 A 同行');
    }
    key(id,'z',true);await settle();await state.queue.drain();
    assert(file.source===original,'撤销应完全恢复原文');
    start();send(id,'pointermove',x,y);send(id,'pointercancel',x,y);
    assert(!preview()&&!viewer.querySelector('.markdown-block-preview')&&markdown.currentSource()===original,'取消不写回');
  }
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 跨列拖拽宽度、四向插入、嵌套、预览尺寸与撤销'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message+' '+error.stack})}
