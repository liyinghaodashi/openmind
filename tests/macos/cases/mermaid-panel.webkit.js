try{
  const path='源/笔记.md',documentFile=window.__fileDragFixture.documents.get(path);
  const equipment='graph LR\nQ[量热仪] -->|共享文件夹| B[原料文件采集计算机]\nF[工分仪] -->|共享文件夹| B\nA[ICP] -->|共享文件夹| B\nB --> Z[collect]\nO[ONH] --> Z';
  documentFile.source='正文\n\n```mermaid\n'+equipment+'\n```\n\n结尾\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  const pele=await import('./vendor/pele/pele.js');
  const {createMermaidPreview}=await import('./markdown/mermaid-preview.js');
  for(const direction of ['LR','TD']){
    const source='flowchart '+direction+'\nA[量热仪] -->|解析完成| D[原料采集计算机]\nB[工分仪] --> D\nC[ICP] --> D';
    const preview=createMermaidPreview(pele,source);
    try{
      const svg=new DOMParser().parseFromString(await (await fetch(preview.url)).text(),'image/svg+xml');
      const tips=[...svg.querySelectorAll('.pele-edge .pele-marker')].map(marker=>/^M([^L]+)/.exec(marker.getAttribute('d'))[1]);
      assert(tips.length===3&&new Set(tips).size===1,direction+' 三条入线应汇到同一点');
      const target=svg.querySelector('.pele-node[data-id="D"]');
      const [x,y]=target.getAttribute('transform').match(/[-\d.]+/g).map(Number);
      const rect=target.querySelector('rect');
      const [tipX,tipY]=tips[0].split(',').map(Number);
      const left=direction==='LR'?Number(rect.getAttribute('x')):0;
      const top=direction==='TD'?Number(rect.getAttribute('y')):0;
      assert(Math.abs(tipX-x-left)<0.1&&Math.abs(tipY-y-top)<0.1,'入线应落在目标边缘中点');
    }finally{URL.revokeObjectURL(preview.url)}
  }
  const branch=createMermaidPreview(pele,'flowchart TD\nA{节点 1} -->|你好| B[节点 2]\nA --> C[节点 3]');
  try{
    const svg=new DOMParser().parseFromString(await (await fetch(branch.url)).text(),'image/svg+xml');
    const paths=[...svg.querySelectorAll('.pele-edge > path:first-child')];
    assert(paths.length===2&&paths.every(path=>/^M[^A-Z]+L[^A-Z]+$/.test(path.getAttribute('d'))),'无遮挡的判断分支应各用一条直线');
  }finally{URL.revokeObjectURL(branch.url)}
  await openDocument(path);await settle();
  const open=async()=>{
    const expand=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
    for(let i=0;i<60&&!expand();i++)await settle();
    expand().click();
  };
  const viewer=document.querySelector('.markdown-code-viewer');
  await open();
  const original=documentFile.source;
  const direction=viewer.querySelector('.markdown-flow-direction');
  const zoomGroup=viewer.querySelector('.markdown-diagram-zoom');
  const checkPosition=()=>{
    const gap=zoomGroup.getBoundingClientRect().left-direction.getBoundingClientRect().right;
    assert(gap>=0&&gap<=10&&direction.nextElementSibling===zoomGroup,'方向按钮应紧挨缩放控件左侧');
  };
  checkPosition();
  const arrowStyle=()=>getComputedStyle(direction.querySelector('svg')).transform;
  assert(arrowStyle()==='none'&&!direction.closest('[title]'),'横向流程图应显示向右箭头且无悬停提示');
  const position=id=>viewer.querySelector('[data-kind="node"][data-id="'+id+'"]').getBoundingClientRect();
  direction.click();await settle();await state.queue.drain();
  checkPosition();
  assert(new DOMMatrix(arrowStyle()).b===1&&!direction.closest('[title]'),'纵向流程图应显示向下箭头且无悬停提示');
  assert(documentFile.source===original.replace('graph LR','graph TD')&&position('B').y>position('A').y,'纵向布局未保存或渲染');
  direction.click();await settle();await state.queue.drain();
  assert(documentFile.source===original&&position('B').x>position('A').x,'横向布局未恢复');
  const checkPanel=()=>assert(viewer.querySelector('.markdown-mermaid-panel')?.childNodes.length===0,'工作台右栏应为空');
  checkPanel();
  const inspectONH=()=>viewer.querySelector('[data-kind="node"][data-id="O"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const changePosition=id=>{
    viewer.querySelector('.markdown-flow-position [aria-haspopup]').click();
    viewer.querySelector('.markdown-flow-position [role=option][value="'+(id?'after:'+id:'')+'"]').click();
  };
  inspectONH();inspectONH();
  const liveEditor=viewer.querySelector('.markdown-node-label-input');
  const initialWidth=position('O').width;
  const initialImage=viewer.querySelector('.markdown-mermaid-expanded image').getAttribute('href');
  liveEditor.value='正在输入较长的中文节点名称';
  liveEditor.setSelectionRange(3,3);
  liveEditor.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
  await settle();
  assert(position('O').width>initialWidth&&document.activeElement===liveEditor&&liveEditor.selectionStart===3,'组词时应同步扩大节点并保留光标');
  assert(viewer.querySelector('.markdown-mermaid-expanded image').getAttribute('href')!==initialImage,'输入时应更新流程图预览');
  liveEditor.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert(position('O').width===initialWidth&&markdown.currentSource()===original,'取消后应恢复节点和原文');
  changePosition('A');await settle();await state.queue.drain();
  const checkEquipment=()=>{
    const icp=position('A'),onh=position('O'),pc=position('B');
    assert(Math.abs(icp.right-onh.right)<2||Math.abs((icp.left+icp.right-onh.left-onh.right)/2)<2,'ONH 应和 ICP 同列');
    assert(onh.top>icp.bottom&&onh.right<pc.left,'ONH 应排在 ICP 下方');
    assert(documentFile.source.includes('O[ONH] --> Z')&&viewer.querySelector('.markdown-connected-target').textContent==='collect','ONH 应直连 collect');
  };
  checkEquipment();
  await openDocument('根.md');await openDocument(path);await settle();await open();inspectONH();checkEquipment();
  changePosition('');await settle();await state.queue.drain();
  assert(documentFile.source===original&&position('O').left>position('A').right,'应恢复自动布局与原文');
  viewer.querySelector('[aria-label^="收起代码块"]').click();await open();checkPanel();
  await openDocument('根.md');await openDocument(path);await settle();await open();checkPanel();
  assert(markdown.currentSource()===original,'重开文档后 Mermaid 原文发生变化');
  const type=viewer.querySelector('[aria-haspopup=listbox]'),dialog=document.getElementById('mermaid-type-dialog');
  const menu=viewer.querySelector('[role=listbox]'),options=[...menu.querySelectorAll('[role=option]')];
  const selected=()=>options.find(option=>option.getAttribute('aria-selected')==='true')?.value;
  const choose=value=>{type.click();options.find(option=>option.value===value).click()};
  assert(selected()==='flowchart'&&options.map(item=>item.textContent).join(',')==='块图,泳道图,流程图,目录树,事件建模图','图类型错误');
  type.click();
  assert(!menu.hidden&&document.activeElement.value==='flowchart','菜单未聚焦当前图类型');
  const press=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  press('ArrowLeft');
  assert(document.activeElement.value==='swimlane'&&selected()==='flowchart','方向键应只移动焦点');
  press('Escape');
  assert(menu.hidden&&!viewer.hidden&&document.activeElement===type,'Esc 应只关闭菜单');
  type.click();
  viewer.querySelector('.markdown-mermaid-expanded image').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
  assert(menu.hidden,'点击画布应关闭菜单');
  choose('swimlane');
  assert(dialog.open&&document.activeElement.value==='cancel','缺少清空确认');
  const cancel=dialog.querySelector('[value="cancel"]'),confirm=dialog.querySelector('[value="switch"]');
  const checkDialogColors=(active,other)=>assert(getComputedStyle(active).backgroundColor==='rgb(32, 32, 32)'&&
    getComputedStyle(other).backgroundColor==='rgb(255, 255, 255)'&&getComputedStyle(active).outlineStyle==='none','确认弹窗应以黑白区分当前选项');
  checkDialogColors(cancel,confirm);
  press('ArrowRight');assert(document.activeElement===confirm,'方向键应切换确认按钮');checkDialogColors(confirm,cancel);
  press('ArrowLeft');assert(document.activeElement===cancel,'方向键应切回取消按钮');checkDialogColors(cancel,confirm);
  cancel.click();await settle();
  assert(selected()==='flowchart'&&markdown.currentSource()===original,'取消后应保留原图');
  choose('swimlane');dialog.querySelector('[value="switch"]').click();await settle();await state.queue.drain();
  const swimlane='swimlane-beta TB\n  subgraph lane1["泳道 1"]\n  end\n  subgraph lane2["泳道 2"]\n  end';
  const laneActions=()=>[...viewer.querySelectorAll('.markdown-lane-actions button')];
  const checkLaneActions=()=>assert(laneActions().map(button=>button.textContent).join(',')==='新建泳道','未选中时应显示泳道操作');
  const changed=original.replace(equipment,swimlane);
  assert(documentFile.source===changed&&selected()==='swimlane'&&!viewer.querySelector('.markdown-diagram-viewport').hidden,'泳道图未保存或预览失败');
  const inlineBlock=markdown.editable.querySelector('[data-mermaid-preview="ready"]');
  const inlineURL=JSON.parse(inlineBlock.style.getPropertyValue('--mermaid-image').slice(4,-1));
  assert(inlineURL===viewer.querySelector('.markdown-mermaid-expanded image').href.baseVal,'正文与工作台应使用相同的泳道图及样式');
  const svg=await (await fetch(viewer.querySelector('.markdown-mermaid-expanded image').href.baseVal)).text();
  const diagram=document.importNode(new DOMParser().parseFromString(svg,'image/svg+xml').documentElement,true);
  diagram.style.position='absolute';
  document.body.append(diagram);
  const lanes=diagram.querySelectorAll('.pele-lane');
  assert(getComputedStyle(lanes[0].querySelector('rect')).fill==='rgb(255, 255, 255)','泳道底色应为白色');
  assert(getComputedStyle(lanes[0].querySelector('.pele-cluster-label')).fontWeight==='600','泳道标题应加粗');
  diagram.remove();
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
  const image=viewer.querySelector('.markdown-mermaid-expanded image'),lane=header('lane1');
  assert(image.parentNode===lane.parentNode.parentNode,'图像与泳道热区应共用同一 SVG 坐标系');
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
  const exportButton=viewer.querySelector('[aria-label="导出为 PNG"]');
  const closeButton=viewer.querySelector('[aria-label^="收起代码块"]');
  const backgrounds=[zoom,exportButton,closeButton].map(control=>getComputedStyle(control).backgroundColor);
  assert(new Set(backgrounds).size===1,'缩放组、导出和收起的背景色应一致');
  const exportBox=exportButton.getBoundingClientRect(),closeBox=closeButton.getBoundingClientRect();
  assert(zoom.parentElement.nextElementSibling===exportButton&&exportButton.nextElementSibling===closeButton&&
    exportBox.left>zoom.getBoundingClientRect().right&&closeBox.left>exportBox.right&&
    exportBox.width===closeBox.width&&exportBox.height===closeBox.height,'导出应与收起按钮等大，独立排列在缩放组右侧');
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
  const zoomKey=key=>viewer.dispatchEvent(new KeyboardEvent('keydown',{key,metaKey:true,bubbles:true,cancelable:true}));
  for(const key of ['=','+','-']){
    assert(!zoomKey(key),'Command 缩放快捷键应由工作台处理');
  }
  assert(Math.abs(image.getBoundingClientRect().width/before[0].width-1.25)<0.001,'键盘应与按钮共用缩放档位');
  const diagramViewport=viewer.querySelector('.markdown-diagram-viewport');
  const anchor=image.getBoundingClientRect();
  const svgWidth=image.ownerSVGElement.clientWidth;
  const clientX=Math.round(anchor.left+anchor.width/3),clientY=Math.round(anchor.top+anchor.height/3);
  const wheel=(deltaY,metaKey)=>diagramViewport.dispatchEvent(new WheelEvent('wheel',{clientX,clientY,deltaY,metaKey,bubbles:true,cancelable:true}));
  assert(wheel(-120,false),'普通滚轮应保留默认行为');
  assert(!wheel(-12000,true),'Command 滚轮应由画布处理');
  const enlarged=image.getBoundingClientRect();
  const ratio=enlarged.width/anchor.width;
  assert(Math.abs(image.ownerSVGElement.clientWidth-svgWidth*ratio)<=ratio,'滚轮放大时 SVG 必须按目标尺寸重新绘制');
  assert(Math.abs(enlarged.width/before[0].width-16)<0.001,'放大上限应为 16 倍');
  assert(Math.abs(enlarged.left+(clientX-anchor.left)*ratio-clientX)<1&&Math.abs(enlarged.top+(clientY-anchor.top)*ratio-clientY)<1,'滚轮缩放应保持光标处的图表位置');
  wheel(12000,true);
  assert(Math.abs(image.getBoundingClientRect().width/before[0].width-0.25)<0.001,'缩小下限应为四分之一');
  action('复位');
  pointer('pointerdown',126,114);pointer('pointerup',126,114);
  clickHeader('lane1');
  clickHeader('lane2');
  assert(header('lane2').getAttribute('aria-pressed')==='true'&&header('lane1').getAttribute('aria-pressed')==='false'&&add().textContent==='新建节点','选中泳道或操作按钮错误');
  assert(markdown.currentSource()===changed,'选择泳道不应修改原文');
  add().click();await settle();await state.queue.drain();
  const populatedSvg=await (await fetch(viewer.querySelector('.markdown-mermaid-expanded image').href.baseVal)).text();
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
  const chainedSvg=await (await fetch(viewer.querySelector('.markdown-mermaid-expanded image').href.baseVal)).text();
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
  await dragTarget('node2',center(node('node3')));
  const sameLane=connected.replace('\n```\n','\nnode2 --> node3\n```\n');
  assert(!viewer.querySelector('[title]:not([aria-label="导出为 PNG"]),svg title'),'除 PNG 导出按钮外，工作台控件和连接行不应显示悬停提示');
  const rows=[...viewer.querySelectorAll('.markdown-node-connection')].map(row=>row.textContent);
  assert(rows.join('|')==='节点 2→节点 1|节点 2→节点 3|节点 2→拖入目标节点','已有连接应逐行显示，拖入行应始终排在最后');
  assert(documentFile.source===sameLane,'有虚连的节点应支持可见箭头');
  await openDocument('根.md');await openDocument(path);await settle();await open();checkLaneActions();
  node('node2').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const inspector=viewer.querySelector('.markdown-mermaid-panel'),divider=viewer.querySelector('.markdown-mermaid-divider');
  assert(inspector.getBoundingClientRect().width>0&&inspector.querySelector('h2').textContent==='节点连线','节点选中后应出现连线面板');
  if(divider.getBoundingClientRect().width){
    const width=inspector.getBoundingClientRect().width;
    divider.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
    assert(inspector.getBoundingClientRect().width>width,'连线面板宽度应可调整');
  }
  assert(connectedLabels()==='节点 1,节点 3','重开后应显示已有目标');
  const edgeField=()=>viewer.querySelectorAll('.markdown-edge-label')[1];
  assert(viewer.querySelectorAll('.markdown-edge-label').length===2&&!drop.parentElement.querySelector('input'),'每条已有连接应独立显示输入框');
  edgeField().focus();edgeField().value='审核 |';
  const edgeNewline=new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true});
  edgeField().dispatchEvent(edgeNewline);
  assert(edgeField() instanceof HTMLTextAreaElement&&!edgeNewline.defaultPrevented&&document.activeElement===edgeField(),'Shift + Enter 应允许原生换行并保留焦点');
  edgeField().value+='\n通过';edgeField().dispatchEvent(new Event('input'));
  edgeField().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await settle();await state.queue.drain();
  const labeled=sameLane.replace('node2 --> node3','node2 -->|"审核 #124;<br/>通过"| node3');
  assert(documentFile.source===labeled,'应仅修改选中的可见连线');
  await openDocument('根.md');await openDocument(path);await settle();await open();node('node2').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  assert(edgeField().value==='审核 |\n通过','连线文字应保存并显示');
  edgeField().focus();edgeField().value='';edgeField().dispatchEvent(new Event('change',{bubbles:true}));await settle();await state.queue.drain();
  assert(documentFile.source===sameLane,'清空文字后应保留连线');
  const remove=viewer.querySelector('[aria-label="删除连接：节点 2 → 节点 3"]');
  assert(remove&&!drop.parentElement.querySelector('button'),'只有已连接行应显示删除按钮');
  const cardBounds=remove.previousElementSibling.getBoundingClientRect(),deleteBounds=remove.getBoundingClientRect();
  assert(deleteBounds.left>cardBounds.right&&deleteBounds.top===cardBounds.top&&deleteBounds.bottom===cardBounds.bottom,'垃圾桶按钮应独立位于连线卡片右侧且与卡片等高');
  remove.click();await settle();await state.queue.drain();
  assert(documentFile.source===connected&&connectedLabels()==='节点 1','应只删除选中的可见连接并保留虚连');
  await openDocument('根.md');await openDocument(path);await settle();await open();
  node('node1').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  assert(connectedLabels()==='','切换到仅有入边的节点应清空目标列表');
  const linkedSvg=await (await fetch(viewer.querySelector('.markdown-mermaid-expanded image').href.baseVal)).text();
  assert(markdown.currentSource()===connected&&linkedSvg.includes('pele-edge'),'重新打开后连接未保存或未渲染');
  diagramViewport.click();checkLaneActions();
  const panelVisible=()=>drawer.getBoundingClientRect().width>0&&!!drawer.querySelector('h2');
  assert(!drawer.querySelector('[aria-label="关闭节点连线面板"]'),'面板应移除关闭按钮');
  assert(panelVisible()&&drop.parentElement.firstChild.textContent==='节点 1','点击空白应保留连线面板和起点');
  clickHeader('lane1');
  assert(panelVisible()&&drop.parentElement.firstChild.textContent==='节点 1','选中泳道应保留展开的面板');
  diagramViewport.click();checkLaneActions();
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
  async function checkNativeCaret(position){
    editor().setSelectionRange(position,position);
    editor().dispatchEvent(new Event('select',{bubbles:true}));
    await settle();
    assert(document.activeElement===editor()&&!editor().hasAttribute('data-global-caret')&&
      document.querySelector('.global-caret').hidden&&getComputedStyle(editor()).caretColor!=='rgba(0, 0, 0, 0)',
      '节点输入应显示 WebKit 原生插入光标');
  }
  await checkNativeCaret(1);
  press('Backspace');assert(node('node2')&&editor(),'编辑节点文字时应保留节点');
  editor().value='取消编辑';
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert(!editor()&&documentFile.source===beforeRename&&!viewer.hidden,'Esc 应取消编辑');
  clickNode();editor().value='这是一条条深"通过"';
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));
  assert(editor(),'输入法确认期间应继续编辑');
  editor().setSelectionRange(6,6);
  const newline=new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true});
  assert(editor().dispatchEvent(newline)&&editor()===document.activeElement,'Shift + Enter 应允许原生换行并保持编辑');
  document.execCommand('insertLineBreak');
  assert(editor().value==='这是一条条深\n"通过"','应在光标处插入换行');
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await settle();await state.queue.drain();
  assert(documentFile.source===beforeRename.replace('node2["节点 2"]','node2["这是一条条深<br/>#34;通过#34;"]'),'改名应只修改节点标签');
  await openDocument('根.md');await openDocument(path);await settle();await open();
  clickNode();
  assert(node('node2').getAttribute('aria-label')==='这是一条条深\n"通过"'&&connectedLabels()==='节点 1','重新打开应保留新名称和已有连接');
  clickNode();
  assert(editor().value==='这是一条条深\n"通过"','重新编辑节点应保留换行');
  editor().value='这是一条条深\n1212';
  for(const scale of ['放大','复位']){
    action(scale);
    await checkNativeCaret(editor().value.indexOf('1'));
    document.execCommand('insertText',false,'X');
    assert(editor().value==='这是一条条深\nX1212','文字应插入第二行行首');
    document.execCommand('delete');
  }
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  clickHeader('lane3');
  assert(add().textContent==='新建节点'&&laneActions()[1]?.textContent==='删除泳道','重开后新泳道应可选择');
  clickHeader('lane3');
  assert(editor()===document.activeElement&&editor().value==='泳道 3','再次点击泳道应编辑当前名称');
  editor().value='审核 "通过"';
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await settle();await state.queue.drain();
  await openDocument('根.md');await openDocument(path);await settle();await open();
  assert(header('lane3').getAttribute('aria-label')==='审核 "通过"'&&documentFile.source.includes('lane3["审核 #34;通过#34;"]'),'泳道改名应保存并在重开后显示');
  const deleteSelected=()=>viewer.querySelector('.markdown-delete-item').click();
  node('node3').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  assert(laneActions()[0]?.textContent==='删除节点','节点选中时应显示删除按钮');
  press('Backspace');await settle();await state.queue.drain();
  assert(!node('node3')&&!documentFile.source.includes('node3')&&node('node4')&&documentFile.source.includes('node2 --> node1'),'删除节点应清理关联边并保留其他节点和边');
  const afterDelete=new DOMParser().parseFromString(await (await fetch(image.href.baseVal)).text(),'image/svg+xml');
  const [first,last]=['node2','node4'].map(id=>afterDelete.querySelector('.pele-node[data-id="'+id+'"]').transform.baseVal.getItem(0).matrix);
  assert(first.e===last.e&&first.f<last.f,'删除中间节点后同泳道应保持单列顺序');
  assert(panelVisible()&&!drawer.querySelector('.markdown-node-drop'),'删除当前节点后保留面板并清理失效起点');
  clickHeader('lane1');deleteSelected();await settle();await state.queue.drain();
  await openDocument('根.md');await openDocument(path);await settle();await open();
  assert(!header('lane1')&&!node('node2')&&!node('node4')&&node('node1')&&header('lane3')&&!documentFile.source.includes('node2 --> node1'),'删除非空泳道应清理成员和跨泳道连接并保存');
  checkLaneActions();
  choose('flowchart');dialog.querySelector('[value="switch"]').click();await settle();await state.queue.drain();
  assert(!dialog.open&&selected()==='flowchart'&&documentFile.source===changed.replace(swimlane,'flowchart TD'),'切换流程图失败');
  const newFlowNode=()=>viewer.querySelector('.markdown-lane-actions button').click();
  newFlowNode();await settle();
  const single=node('node1');
  const checkNodeSize=()=>{
    const box=single.getBoundingClientRect(),native=single.getBBox();
    assert(Math.abs(box.width-native.width)<1&&Math.abs(box.height-native.height)<1,'单节点应按原始尺寸显示');
    const point=center(single);
    assert(document.elementFromPoint(point.clientX,point.clientY)===single,'流程节点热区未对齐');
  };
  checkNodeSize();single.dispatchEvent(new MouseEvent('click',{bubbles:true}));await settle();
  checkNodeSize();
  action('放大');
  assert(single.getBoundingClientRect().width>single.getBBox().width,'流程节点未放大');
  action('复位');checkNodeSize();
  newFlowNode();await settle();
  const shapeButtons=[...viewer.querySelectorAll('[aria-label="节点形状"] button')];
  assert(shapeButtons.map(button=>button.textContent).join(',')==='步骤,判断,开始／结束,输入／输出'&&
    shapeButtons.every(button=>button.firstElementChild?.localName==='svg'),'四个形状按钮应显示图标和中文名称');
  shapeButtons[0].focus();press('ArrowLeft');
  assert(document.activeElement===shapeButtons[3]&&shapeButtons[0].getAttribute('aria-pressed')==='true','方向键应移动形状焦点');
  assert(!viewer.querySelector('[aria-label="流程方向"]'),'工具栏应省略流程方向');
  for(const shape of ['rect','stadium','lean-r','diam']){
    shapeButtons.find(button=>button.value===shape).click();
    const hit=node('node1');
    hit.focus();
    assert(document.activeElement===hit&&getComputedStyle(hit).outlineStyle==='none'&&
      getComputedStyle(hit).stroke!=='none','聚焦节点应仅沿形状描边');
    hit.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    const input=editor(),style=getComputedStyle(input);
    assert(style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.boxShadow==='none'&&
      getComputedStyle(hit).fill==='rgb(255, 255, 255)','输入时应保留节点轮廓并遮住旧文字');
    const first=input.getBoundingClientRect(),bounds=hit.getBoundingClientRect();
    assert(Math.abs(first.top+first.height/2-bounds.top-bounds.height/2)<2,'单行输入文字应在节点内垂直居中');
    input.value='第一行\n第二行';input.dispatchEvent(new Event('input'));await settle();
    assert(input.getBoundingClientRect().height>first.height,'节点输入框应随多行文字增高');
    input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  }
  await dragTarget('node1',center(node('node2')));
  const directSource=documentFile.source;
  await dragTarget('node1',center(node('node2')));
  await dragTarget('node1',center(type));
  assert(documentFile.source===directSource&&!viewer.querySelector('.markdown-connection-preview,.connection-target'),'重复连线或拖到空处应清理预览并保留原文');
  await settle();await state.queue.drain();
  assert(documentFile.source.includes('flowchart TD')&&documentFile.source.includes('node1@{ shape: diam }')&&
    documentFile.source.includes('node1 --> node2'),'流程图方向、形状或连线未保存');
  await openDocument('根.md');await openDocument(path);await settle();await open();
  node('node1').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  assert(connectedLabels()==='节点 2'&&viewer.querySelector('[aria-label="节点形状"] [aria-pressed=true]').value==='diam','重开流程图后节点或连线丢失');
  const edgeInput=viewer.querySelector('.markdown-edge-label');
  edgeInput.focus();press('Delete');assert(node('node1'),'编辑连线文字时应保留节点');
  node('node1').focus();press('Delete');await settle();await state.queue.drain();
  assert(!node('node1')&&node('node2')&&!documentFile.source.includes('node1'),'删除流程节点应清理形状及关联边');
  viewer.querySelector('[aria-label^="收起代码块"]').click();
  assert(markdown.editable.querySelector('[data-mermaid-preview="ready"] pre code').textContent.includes('node2'),'正文预览未同步');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Mermaid type switch, confirmation, inline preview, save and reopen'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
