try{
  const path='源/笔记.md';
  const file=window.__fileDragFixture.documents.get(path);
  file.source=['~~~map','swimlane-beta TB','  subgraph lane1["泳道 1"]','  end','~~~','','~~~mermaid','flowchart TD','A --> B','~~~'].join('\n');
  const original=file.source;
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);await settle();
  const selector='button[aria-label="放大代码块"]';
  for(let i=0;i<60&&document.querySelectorAll(selector).length<2;i++)await settle();
  const buttons=document.querySelectorAll(selector);
  const viewer=document.querySelector('.markdown-code-viewer');
  const tab=()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));
  buttons[0].click();
  const focused=document.activeElement;
  assert(!tab()&&document.activeElement===focused&&markdown.currentSource()===original,'未选中泳道时 Tab 应保持原状');
  const lane=viewer.querySelector('[data-id="lane1"]');
  lane.focus();lane.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  tab();await settle();await state.queue.drain();
  assert(file.source.includes('subgraph lane1["泳道 1"]\n    node1["节点 1"]\n  end'),'Tab 应在选中的泳道新建节点');
  viewer.querySelector('[aria-label^="收起代码块"]').click();
  buttons[1].click();tab();await settle();await state.queue.drain();
  assert(file.source.includes('A --> B\n  node1["节点 1"]'),'流程图应支持 Tab 新建节点');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Mermaid 工作台 Tab 新建节点'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
