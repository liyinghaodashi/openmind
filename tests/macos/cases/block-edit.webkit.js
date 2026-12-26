try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const original=file.source='~~~mermaid\nblock\ncolumns 5\nspace\nblock:L1["依赖"]:3\n  block:G["模块"]\n    A["依赖\n（BOM）"]\n  end\nend\nB1["新节点"]\n~~~\n';
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  async function settle(){
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await state.queue.drain();
  }
  await openDocument(path);
  const expand=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!expand();i++)await settle();
  expand().click();await settle();
  const viewer=document.querySelector('.markdown-code-viewer');
  const hit=id=>viewer.querySelector('[data-kind][data-id="'+id+'"]');
  const select=id=>hit(id).dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const remove=async()=>{viewer.querySelector('.markdown-delete-item').click();await settle()};
  select('L1');await settle();
  const group=hit('L1');
  group.setPointerCapture=()=>{};
  function pointer(type,el){
    const rect=el.getBoundingClientRect();
    group.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:3,isPrimary:true,
      clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2}));
  }
  pointer('pointerdown',group);
  pointer('pointermove',hit('B1'));
  assert(viewer.querySelector('.markdown-block-drop')&&markdown.currentSource()===original,'容器整体移动应先预览');
  pointer('pointerup',hit('B1'));await settle();
  assert(file.source.indexOf('B1[')<file.source.indexOf('block:L1')&&hit('A'),'容器交换保留子块');
  hit('A').dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));
  await settle();
  assert(file.source===original,'一次撤销容器移动');
  select('B1');await settle();
  assert(viewer.querySelector('#block-sort-options [value=L1]'),'同层容器应可作为参照');
  await remove();
  assert(!hit('B1')&&hit('A'),'多行标签旁的顶层节点应可删除');
  hit('A').dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));
  await settle();
  assert(file.source===original,'一次撤销恢复原图');
  select('B1');await settle();
  viewer.querySelector('[aria-controls=block-move-options]').click();
  viewer.querySelector('#block-move-options [value=G]').click();
  await settle();
  assert(file.source.includes('B1["新节点"]\n  end'),'移动至内层容器');
  await remove();
  assert(!hit('B1')&&hit('G'),'可删除移入的子块');
  select('A');await remove();
  assert(!hit('A')&&hit('G'),'删除最后子块保留容器');
  select('G');await remove();
  assert(!hit('G')&&hit('L1'),'删除空容器保留外层');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 块图跨层移动、删除与撤销'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
