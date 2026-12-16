try{
  const path='源/笔记.md';
  const file=window.__fileDragFixture.documents.get(path);
  file.source=['~~~map','swimlane-beta TB','  subgraph lane1["泳道 1"]','  end','~~~','','~~~mermaid','flowchart TD','A --> B','~~~','','~~~mermaid','block','columns 3','X Y["L1 BOM 依赖清单层 ｜ v4ward-dependencies 统一管理第三方依赖版本，包含所有业务模块和公共组件"]','X --> Y','~~~'].join('\n');
  const original=file.source;
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);await settle();
  const buttons=()=>[...markdown.editable.querySelectorAll('[data-type="code-block-close-marker"]')].map(marker=>marker.shadowRoot?.querySelector('button'));
  for(let i=0;i<60&&!buttons()[2];i++)await settle();
  const viewer=document.querySelector('.markdown-code-viewer');
  const tab=()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));
  function clearSelection(){
    viewer.querySelector('.markdown-diagram-viewport').click();
    assert(panel.clientWidth>0&&panel.hasChildNodes(),'点击空白应保留抽屉');
  }
  buttons()[0].click();
  const panel=viewer.querySelector('.markdown-mermaid-panel');
  const focused=document.activeElement;
  assert(!tab()&&document.activeElement===focused&&markdown.currentSource()===original,'未选中泳道时 Tab 应保持原状');
  const lane=viewer.querySelector('[data-id="lane1"]');
  lane.focus();lane.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  tab();await settle();await state.queue.drain();
  assert(file.source.includes('subgraph lane1["泳道 1"]\n    node1["节点 1"]\n  end'),'Tab 应在选中的泳道新建节点');
  async function tabFrom(id){
    viewer.querySelector('[data-kind="node"][data-id="'+id+'"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
    tab();await settle();await state.queue.drain();
  }
  await tabFrom('node1');
  assert(file.source.includes('node2["节点 2"]')&&file.source.includes('end\nnode1 --> node2')&&
    viewer.querySelector('.markdown-connected-target')?.textContent==='节点 2','Tab 应在同泳道新建节点并从选中节点连线');
  clearSelection();
  viewer.querySelector('[aria-label^="收起代码块"]').click();
  buttons()[1].click();tab();await settle();await state.queue.drain();
  assert(file.source.includes('A --> B\n  node1["节点 1"]'),'流程图应支持 Tab 新建节点');
  await tabFrom('A');
  assert(file.source.includes('node2["节点 2"]\n  A --> node2')&&
    [...viewer.querySelectorAll('.markdown-connected-target')].map(el=>el.textContent).join(',')==='B,节点 2','Tab 应保留已有出边并指向新流程节点');
  clearSelection();
  viewer.querySelector('[aria-label^="收起代码块"]').click();
  buttons()[2].click();
  await tabFrom('X');
  assert(file.source.includes('X --> Y\nB1["新节点"]')&&!file.source.includes('X --> B1'),'块图 Tab 只新增节点，保留原有连线');
  assert(panel.querySelector('[aria-controls="block-column-options"]')&&!panel.textContent.includes('节点连线')&&
    !panel.querySelector('.markdown-node-connection,.markdown-edge-label,.markdown-remove-connection'),'块图只保留节点布局');
  clearSelection();
  const x=viewer.querySelector('[data-kind=node][data-id=X]');
  assert(x.getAttribute('aria-pressed')==='false'&&panel.clientWidth>0&&panel.querySelector('.markdown-block-layout'),'点击空白应取消选中并保留块图布局面板');
  x.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const trigger=id=>viewer.querySelector('[aria-controls="block-'+id+'-options"]');
  const key=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  assert(!viewer.querySelector('.markdown-lane-actions select,.markdown-flow-position select'),'块图不使用原生下拉框');
  trigger('span').focus();
  key('ArrowRight');
  assert(document.activeElement===trigger('shape'),'左右键切换工具');
  trigger('span').click();
  const spans=viewer.querySelectorAll('#block-span-options [role=option]');
  assert(spans.length===12&&spans[0].offsetTop===spans[3].offsetTop&&spans[4].offsetTop>spans[0].offsetTop,'跨列应按四列显示');
  key('ArrowDown');
  assert(document.activeElement===spans[4],'下方向键移动一行');
  key('Escape');
  assert(document.activeElement===trigger('span')&&trigger('span').getAttribute('aria-expanded')==='false','Esc 收起并恢复焦点');
  trigger('span').click();
  key('ArrowRight');
  document.activeElement.click();
  await settle();await state.queue.drain();
  assert(file.source.includes('X:2')&&document.activeElement===trigger('span'),'跨列写回并恢复焦点');
  trigger('shape').click();
  viewer.querySelector('#block-shape-options [value=diamond]').click();
  await settle();await state.queue.drain();
  assert(file.source.includes('X{"X"}:2'),'形状写回应保留跨列');
  assert([...panel.querySelectorAll('h2')].map(h=>h.textContent).join() === '节点排序,节点分组','排序与分组应分开');
  trigger('sort').click();
  panel.querySelector('#block-sort-options [value=Y]').click();
  panel.querySelector('[value=below]').click();
  await settle();await state.queue.drain();
  const point=id=>viewer.querySelector('[data-kind=node][data-id="'+id+'"]').getBoundingClientRect();
  assert(point('X').top>point('Y').bottom&&!file.source.includes('block:column'),'排序应移动到下方且不创建分组');
  const layout=trigger('column');
  assert(panel.scrollWidth===panel.clientWidth,'长选项未选中时不应撑宽布局面板');
  layout.click();
  await settle();
  assert(panel.clientWidth>0&&panel.scrollWidth===panel.clientWidth,'长节点名不应撑宽布局面板 '+panel.scrollWidth+'/'+panel.clientWidth);
  panel.querySelector('#block-column-options [value=Y]').click();
  await settle();await state.queue.drain();
  assert(file.source.includes('block:column1')&&file.source.includes('columns 1'),'同列选择写回原文');
  panel.querySelector('.markdown-block-leave').click();
  await settle();await state.queue.drain();
  assert(!file.source.includes('block:column1')&&!panel.querySelector('.markdown-block-leave'),'两节点解除分组后不保留外框');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Mermaid 工作台 Tab 新建节点'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
