try{
  const path='源/笔记.md',documentFile=window.__fileDragFixture.documents.get(path);
  documentFile.source='正文\n\n```mermaid\ngraph LR\nA --> B\n```\n\n结尾\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);await settle();
  const open=async()=>{
    const selector='button[aria-label="放大代码块"]';
    for(let i=0;i<60&&!document.querySelector(selector);i++)await settle();
    document.querySelector(selector).click();
  };
  const viewer=document.querySelector('.markdown-code-viewer');
  await open();
  const original=documentFile.source;
  const checkPanel=()=>assert(viewer.querySelector('.markdown-mermaid-panel')?.childNodes.length===0,'工作台右栏应为空');
  checkPanel();
  viewer.querySelector('[aria-label^="收起代码块"]').click();await open();checkPanel();
  await openDocument('根.md');await openDocument(path);await settle();await open();checkPanel();
  assert(markdown.currentSource()===original,'重开文档后 Mermaid 原文发生变化');
  const type=viewer.querySelector('[aria-haspopup=listbox]'),dialog=document.getElementById('mermaid-type-dialog');
  const menu=viewer.querySelector('[role=listbox]'),options=[...menu.querySelectorAll('[role=option]')];
  const selected=()=>options.find(option=>option.getAttribute('aria-selected')==='true')?.value;
  const choose=value=>{type.click();options.find(option=>option.value===value).click()};
  assert(selected()==='flowchart'&&options.map(item=>item.textContent).join(',')==='泳道图,流程图','图类型错误');
  type.click();
  assert(!menu.hidden&&document.activeElement.value==='flowchart','菜单未聚焦当前图类型');
  const press=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  press('ArrowLeft');
  assert(document.activeElement.value==='swimlane'&&selected()==='flowchart','方向键应只移动焦点');
  press('Escape');
  assert(menu.hidden&&!viewer.hidden&&document.activeElement===type,'Esc 应只关闭菜单');
  type.click();
  viewer.querySelector('img').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
  assert(menu.hidden,'点击画布应关闭菜单');
  choose('swimlane');
  assert(dialog.open&&document.activeElement.value==='cancel','缺少清空确认');
  dialog.querySelector('[value="cancel"]').click();await settle();
  assert(selected()==='flowchart'&&markdown.currentSource()===original,'取消后应保留原图');
  choose('swimlane');dialog.querySelector('[value="switch"]').click();await settle();await state.queue.drain();
  const swimlane='swimlane-beta TB\n  subgraph lane1["泳道 1"]\n  end\n  subgraph lane2["泳道 2"]\n  end';
  const laneActions=()=>[...viewer.querySelectorAll('.markdown-lane-actions button')];
  const checkLaneActions=()=>assert(laneActions().map(button=>button.textContent).join(',')==='新建泳道','未选中时应显示泳道操作');
  const changed=original.replace('graph LR\nA --> B',swimlane);
  assert(documentFile.source===changed&&selected()==='swimlane'&&!viewer.querySelector('img').hidden,'泳道图未保存或预览失败');
  const svg=await (await fetch(viewer.querySelector('img').src)).text();
  const lanes=new DOMParser().parseFromString(svg,'image/svg+xml').querySelectorAll('.pele-lane');
  assert([...lanes].map(lane=>lane.textContent.trim()).sort().join(',')==='泳道 1,泳道 2','默认泳道未渲染');
  for(const lane of lanes){
    const outline=lane.querySelector('rect');
    assert(Number(outline.getAttribute('height'))>=7*Number(outline.getAttribute('width')),'默认泳道应为纵向长条');
  }
  await openDocument('根.md');await openDocument(path);await settle();await open();
  assert(selected()==='swimlane'&&markdown.currentSource()===changed,'重新打开后图类型错误');
  choose('flowchart');await settle();await state.queue.drain();
  assert(!dialog.open&&documentFile.source===changed.replace(swimlane,'flowchart TD'),'空图切换失败');
  choose('swimlane');await settle();await state.queue.drain();
  const header=id=>viewer.querySelector('.markdown-swimlane-headers [data-id="'+id+'"]');
  const add=()=>viewer.querySelector('.markdown-lane-actions button');
  function clickHeader(id){
    const rect=header(id).getBoundingClientRect();
    const target=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
    assert(target===header(id),'泳道头部无法点选');
    target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  }
  const image=viewer.querySelector('img'),lane=header('lane1');
  assert(!image.draggable,'工作台图表应禁用原生图片拖动');
  const before=[image,lane,type].map(el=>el.getBoundingClientRect());
  lane.setPointerCapture=()=>{};
  const pointer=(kind,x,y)=>lane.dispatchEvent(new PointerEvent(kind,{bubbles:true,isPrimary:true,pointerId:1,clientX:x,clientY:y}));
  pointer('pointerdown',100,100);pointer('pointermove',126,114);pointer('pointerup',126,114);
  lane.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
  checkLaneActions();
  for(const [i,el] of [image,lane,type].entries()){
    const box=el.getBoundingClientRect();
    assert(Math.abs(box.x-before[i].x-(i<2?26:0))<1&&Math.abs(box.y-before[i].y-(i<2?14:0))<1,'图表与泳道热区应同步平移，工具栏应固定');
  }
  const zoom=viewer.querySelector('.markdown-diagram-zoom');
  const action=name=>zoom.querySelector('[aria-label="'+name+'"]').click();
  const zoomBounds=zoom.getBoundingClientRect();
  action('放大');
  assert(image.getBoundingClientRect().width>before[0].width&&lane.getBoundingClientRect().width>before[1].width,'图表和泳道热区应同步放大');
  action('缩小');
  assert(Math.abs(image.getBoundingClientRect().width-before[0].width)<1,'缩小应回到上一级比例');
  action('缩小');action('复位');
  for(const [i,el] of [image,lane].entries()){
    const box=el.getBoundingClientRect();
    assert(Math.abs(box.width-before[i].width)<1&&Math.abs(box.x-before[i].x)<1&&Math.abs(box.y-before[i].y)<1,'复位应恢复比例和位置');
  }
  assert(zoom.getBoundingClientRect().x===zoomBounds.x&&zoom.getBoundingClientRect().y===zoomBounds.y,'缩放按钮应固定在画布上');
  pointer('pointerdown',126,114);pointer('pointerup',126,114);
  clickHeader('lane1');
  clickHeader('lane2');
  assert(header('lane2').getAttribute('aria-pressed')==='true'&&header('lane1').getAttribute('aria-pressed')==='false'&&add().textContent==='新建节点','选中泳道或操作按钮错误');
  assert(markdown.currentSource()===changed,'选择泳道不应修改原文');
  add().click();await settle();await state.queue.drain();
  const populatedSvg=await (await fetch(viewer.querySelector('img').src)).text();
  const populated=new DOMParser().parseFromString(populatedSvg,'image/svg+xml');
  const emptyHeight=Number(lanes[0].querySelector('rect').getAttribute('height'));
  for(const outline of populated.querySelectorAll('.pele-lane > rect:first-child')){
    assert(Number(outline.getAttribute('height'))>=emptyHeight,'新建节点后泳道变短');
  }
  const withNode=changed.replace('lane2["泳道 2"]','lane2["泳道 2"]\n    node1["节点 1"]');
  assert(documentFile.source===withNode&&header('lane2').getAttribute('aria-pressed')==='true','创建节点后泳道或保存结果错误');
  clickHeader('lane1');
  add().click();await settle();await state.queue.drain();
  const withBoth=withNode.replace('lane1["泳道 1"]','lane1["泳道 1"]\n    node2["节点 2"]');
  assert(documentFile.source===withBoth,'第二个节点写入错误');
  add().click();await settle();
  add().click();await settle();await state.queue.drain();
  const chain=withBoth.replace('node2["节点 2"]','node2["节点 2"]\n    node3["节点 3"]\n    node2 ~~~ node3\n    node4["节点 4"]\n    node3 ~~~ node4');
  assert(documentFile.source===chain,'同泳道连续新建节点应逐个虚连');
  const chainedSvg=await (await fetch(viewer.querySelector('img').src)).text();
  const graph=new DOMParser().parseFromString(chainedSvg,'image/svg+xml');
  const positions=['node2','node3','node4'].map(id=>graph.querySelector('.pele-node[data-id="'+id+'"]').transform.baseVal.getItem(0).matrix);
  assert(positions.every((pos,i)=>pos.e===positions[0].e&&(!i||pos.f>positions[i-1].f))&&!graph.querySelector('.pele-edge'),'虚连节点应从上向下排列且隐藏连线');
  await openDocument('根.md');await openDocument(path);await settle();await open();checkLaneActions();
  assert(markdown.currentSource()===chain,'重开后泳道节点丢失');
  const node=id=>viewer.querySelector('[data-kind="node"][data-id="'+id+'"]');
  function center(el){
    const r=el.getBoundingClientRect();
    return {clientX:r.x+r.width/2,clientY:r.y+r.height/2};
  }
  const start=node('node2');
  const startPoint=center(start);
  assert(document.elementFromPoint(startPoint.clientX,startPoint.clientY)===start,'起点热区未对齐');
  start.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
  const drawer=viewer.querySelector('.markdown-mermaid-panel');
  const entrance=drawer.getAnimations()[0];
  if(matchMedia('(prefers-reduced-motion: no-preference)').matches){
    assert(entrance?.animationName==='mermaid-drawer-in','展开侧栏应播放抽屉动画');
    node('node1').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
    assert(drawer.getAnimations()[0]===entrance,'切换节点不应重播动画');
    start.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
    await entrance.finished;
  }else assert(!entrance,'减少动态效果时应直接显示侧栏');
  const drop=viewer.querySelector('.markdown-node-drop');
  for(const label of [type,...drop.parentElement.children]){
    assert(getComputedStyle(label).webkitUserSelect==='none','工作台标签不应被拖选');
  }
  assert(start.getAttribute('aria-pressed')==='true'&&drop.parentElement.firstChild.textContent==='节点 2','右栏应显示所选起点');
  const connectedLabels=()=>Array.from(viewer.querySelectorAll('.markdown-connected-target'),el=>el.textContent).join(',');
  assert(connectedLabels()==='','虚连不应出现在目标列表');
  async function dragTarget(id,destination){
    const hit=node(id);
    hit.setPointerCapture=()=>{};
    const send=(type,point)=>hit.dispatchEvent(new PointerEvent(type,{...point,pointerId:3,isPrimary:true,bubbles:true}));
    send('pointerdown',center(hit));send('pointermove',destination);send('pointerup',destination);
    await settle();await state.queue.drain();
  }
  await dragTarget('node1',center(type));
  assert(documentFile.source===chain&&!document.querySelector('.markdown-node-drag'),'放弃连接不应修改文档');
  await dragTarget('node1',center(drop));
  const connected=chain.replace('\n```\n','\nnode2 --> node1\n```\n');
  assert(documentFile.source===connected&&node('node2').getAttribute('aria-pressed')==='true','跨泳道连接方向或保存错误');
  await dragTarget('node1',center(drop));
  assert(documentFile.source===connected,'重复拖入不应重复连线');
  await dragTarget('node3',center(drop));
  const sameLane=connected.replace('\n```\n','\nnode2 --> node3\n```\n');
  assert(!viewer.querySelector('[title],svg title'),'工作台控件和连接行不应显示悬停提示');
  const rows=[...viewer.querySelectorAll('.markdown-node-connection')].map(row=>row.textContent);
  assert(rows.join('|')==='节点 2→节点 1|节点 2→节点 3|节点 2→拖入目标节点','已有连接应逐行显示，拖入行应始终排在最后');
  assert(documentFile.source===sameLane,'有虚连的节点应支持可见箭头');
  await openDocument('根.md');await openDocument(path);await settle();await open();checkLaneActions();
  node('node2').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const inspector=viewer.querySelector('.markdown-mermaid-panel'),divider=viewer.querySelector('.markdown-mermaid-divider');
  assert(inspector.getBoundingClientRect().width>0&&inspector.querySelector('h2').textContent==='节点连线','节点选中后应出现连线面板');
  if(divider.getBoundingClientRect().width){
    const width=image.getBoundingClientRect().width;
    divider.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
    assert(image.getBoundingClientRect().width<width,'连线面板宽度应可调整');
  }
  assert(connectedLabels()==='节点 1,节点 3','重开后应显示已有目标');
  const edgeField=()=>viewer.querySelectorAll('.markdown-edge-label')[1];
  assert(viewer.querySelectorAll('.markdown-edge-label').length===2&&!drop.parentElement.querySelector('input'),'每条已有连接应独立显示输入框');
  edgeField().focus();edgeField().value='审核 | 通过';edgeField().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await settle();await state.queue.drain();
  const labeled=sameLane.replace('node2 --> node3','node2 -->|"审核 #124; 通过"| node3');
  assert(documentFile.source===labeled,'应仅修改选中的可见连线');
  await openDocument('根.md');await openDocument(path);await settle();await open();node('node2').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  assert(edgeField().value==='审核 | 通过','连线文字应保存并显示');
  edgeField().focus();edgeField().value='';edgeField().dispatchEvent(new Event('change',{bubbles:true}));await settle();await state.queue.drain();
  assert(documentFile.source===sameLane,'清空文字后应保留连线');
  const remove=viewer.querySelector('[aria-label="删除连接：节点 2 → 节点 3"]');
  assert(remove&&!drop.parentElement.querySelector('button'),'只有已连接行应显示删除按钮');
  remove.click();await settle();await state.queue.drain();
  assert(documentFile.source===connected&&connectedLabels()==='节点 1','应只删除选中的可见连接并保留虚连');
  await openDocument('根.md');await openDocument(path);await settle();await open();
  node('node1').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  assert(connectedLabels()==='','切换到仅有入边的节点应清空目标列表');
  const linkedSvg=await (await fetch(viewer.querySelector('img').src)).text();
  assert(markdown.currentSource()===connected&&linkedSvg.includes('pele-edge'),'重新打开后连接未保存或未渲染');
  image.click();checkLaneActions();
  laneActions()[0].click();await settle();await state.queue.drain();
  assert(documentFile.source.includes('subgraph lane3["泳道 3"]')&&header('lane3'),'新泳道应保存并渲染');
  const vertical=header('lane3').getBoundingClientRect();
  assert(vertical.width>vertical.height,'纵向泳道应显示顶部标题');
  await openDocument('根.md');await openDocument(path);await settle();await open();checkLaneActions();
  const clickNode=()=>node('node2').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
  const editor=()=>viewer.querySelector('.markdown-node-label-input');
  const beforeRename=documentFile.source;
  clickNode();assert(!editor(),'首次点击应选中节点');
  clickNode();assert(document.activeElement===editor()&&editor().value==='节点 2','再次点击应在节点内编辑');
  editor().value='取消编辑';
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert(!editor()&&documentFile.source===beforeRename&&!viewer.hidden,'Esc 应取消编辑');
  clickNode();editor().value='审核 "通过"';
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));
  assert(editor(),'输入法确认期间应继续编辑');
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await settle();await state.queue.drain();
  assert(documentFile.source===beforeRename.replace('node2["节点 2"]','node2["审核 #34;通过#34;"]'),'改名应只修改节点标签');
  await openDocument('根.md');await openDocument(path);await settle();await open();
  clickNode();
  assert(node('node2').getAttribute('aria-label')==='审核 "通过"'&&connectedLabels()==='节点 1','重新打开应保留新名称和已有连接');
  clickHeader('lane3');
  assert(add().textContent==='新建节点'&&laneActions().length===1,'重开后新泳道应可选择');
  clickHeader('lane3');
  assert(editor()===document.activeElement&&editor().value==='泳道 3','再次点击泳道应编辑当前名称');
  editor().value='审核 "通过"';
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await settle();await state.queue.drain();
  await openDocument('根.md');await openDocument(path);await settle();await open();
  assert(header('lane3').getAttribute('aria-label')==='审核 "通过"'&&documentFile.source.includes('lane3["审核 #34;通过#34;"]'),'泳道改名应保存并在重开后显示');
  choose('flowchart');dialog.querySelector('[value="switch"]').click();await settle();await state.queue.drain();
  assert(!dialog.open&&selected()==='flowchart'&&documentFile.source===changed.replace(swimlane,'flowchart TD'),'切换流程图失败');
  viewer.querySelector('[aria-label^="收起代码块"]').click();
  assert(markdown.editable.querySelector('[data-mermaid-preview="ready"] pre code').textContent.trim()==='flowchart TD','正文预览未同步');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Mermaid type switch, confirmation, inline preview, save and reopen'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
