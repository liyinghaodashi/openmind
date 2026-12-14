try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const original='正文\n\n```mermaid\nflowchart TD\nA[起点] --> B[终点]\n```\n\n结尾\n';
  file.source=original;
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);await settle();
  const block=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!block();i++)await settle();
  block().click();
  const viewer=document.querySelector('.markdown-code-viewer');
  const toggle=viewer.querySelector('.markdown-source-button');
  const field=()=>viewer.querySelector('.markdown-mermaid-source-input');
  const sourceView=viewer.querySelector('.markdown-mermaid-source');
  const viewport=viewer.querySelector('.markdown-diagram-viewport');
  const panel=viewer.querySelector('.markdown-mermaid-panel');
  const error=viewer.querySelector('.markdown-mermaid-error');
  const edit=async value=>{
    field().value=value;
    field().dispatchEvent(new Event('input'));
    await wait(350);await settle();await state.queue.drain();
  };
  assert(toggle&&toggle.getAttribute('aria-label')==='显示原文'&&toggle.getAttribute('aria-pressed')==='false','工作台应提供显示原文按钮');
  assert(toggle.nextElementSibling===viewer.querySelector('.markdown-flow-direction'),'原文按钮应位于方向按钮左侧');
  toggle.click();await settle();
  assert(!sourceView.hidden&&document.activeElement===field()&&field().value==='flowchart TD\nA[起点] --> B[终点]\n','原文模式应显示当前 Mermaid 代码');
  assert(viewport.hidden&&panel.hidden&&viewer.querySelector('.markdown-mermaid-divider').hidden,'原文模式应占满整个画布');
  assert(viewer.querySelector('.markdown-flow-direction').hidden&&viewer.querySelector('.markdown-diagram-zoom').hidden&&
    viewer.querySelector('[aria-label="导出为 PNG"]').hidden&&viewer.querySelector('.markdown-mermaid-type').hidden&&
    viewer.querySelector('.markdown-lane-actions').hidden,'原文模式应隐藏图表控件');
  assert(toggle.getAttribute('aria-pressed')==='true'&&toggle.getAttribute('aria-label')==='显示图表','原文模式按钮状态错误');
  const panes=viewer.querySelector('.markdown-mermaid-panes');
  assert(Math.abs(field().getBoundingClientRect().width-(panes.getBoundingClientRect().width-32))<2,'原文应占满整个画布宽度');
  await edit('flowchart TD\nA[起点] --> B[终点]\nC[新节点] --> B\n');
  assert(file.source===original.replace('A[起点] --> B[终点]','A[起点] --> B[终点]\nC[新节点] --> B'),'原文编辑应写回文档');
  assert(!sourceView.hidden&&viewport.hidden&&document.activeElement===field(),'原文编辑后仍应停留在原文模式');
  toggle.click();await settle();await state.queue.drain();
  assert(sourceView.hidden&&!viewport.hidden&&document.activeElement===toggle,'应返回图表并把焦点还给原文按钮');
  assert(viewer.querySelector('.markdown-swimlane-headers [data-id="C"]'),'编辑后的节点应出现在图表中');
  assert(toggle.getAttribute('aria-label')==='显示原文'&&toggle.getAttribute('aria-pressed')==='false','返回图表后按钮状态错误');
  toggle.click();await settle();
  await edit('flowchart TD\nA -->');
  toggle.click();await settle();
  assert(!error.hidden&&error.textContent.includes('语法错误')&&viewport.hidden,'语法错误应提示');
  assert(toggle.getBoundingClientRect().width>0&&toggle.getAttribute('aria-label')==='显示原文','语法错误时仍应能切换原文');
  toggle.click();await settle();
  assert(field().value==='flowchart TD\nA -->','语法错误后应保留原文');
  await edit('flowchart TD\nA --> B\n');
  toggle.click();await settle();
  assert(error.hidden&&!viewport.hidden&&viewer.querySelector('[data-kind="node"][data-id="B"]'),'修正原文后应恢复图表');
  toggle.click();await settle();
  viewer.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  assert(viewer.hidden,'原文模式按 Esc 应收起工作台');
  block().click();await settle();
  assert(viewer.hidden===false&&sourceView.hidden&&!viewport.hidden&&toggle.getAttribute('aria-pressed')==='false','重开工作台应回到图表');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Mermaid 工作台原文开关'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
