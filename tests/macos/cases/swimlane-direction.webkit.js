try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const original='正文\n\n```mermaid\nswimlane-beta TB\n  subgraph lane1["泳道 1"]\n    node1["节点 1"]\n  end\n  subgraph lane2["泳道 2"]\n    node2["节点 2"]\n  end\nnode1 --> node2\n```\n\n结尾\n';
  file.source=original;
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);await settle();
  const block=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!block();i++)await settle();
  block().click();
  const viewer=document.querySelector('.markdown-code-viewer');
  const direction=viewer.querySelector('.markdown-flow-direction');
  const box=el=>el.getBoundingClientRect();
  const header=id=>viewer.querySelector('.markdown-swimlane-headers [data-id="'+id+'"]');
  const node=id=>viewer.querySelector('.markdown-swimlane-headers [data-kind="node"][data-id="'+id+'"]');
  const arrow=()=>new DOMMatrix(getComputedStyle(direction.querySelector('svg')).transform);
  const vertical=()=>box(header('lane1')).width>box(header('lane1')).height;
  assert(!direction.hidden&&box(direction).width>0&&direction.nextElementSibling===viewer.querySelector('.markdown-diagram-zoom'),'泳道图应显示方向按钮');
  assert(direction.value==='LR'&&direction.getAttribute('aria-label')==='切换为从左到右'&&arrow().b===1,'纵向泳道图应提示切换为横向');
  assert(vertical()&&box(node('node1')).top<box(node('node2')).top,'初始应为纵向泳道');
  direction.click();await settle();await state.queue.drain();
  assert(file.source===original.replace('swimlane-beta TB','swimlane-beta LR'),'横向泳道图未保存');
  assert(direction.value==='TB'&&direction.getAttribute('aria-label')==='切换为从上到下'&&arrow().b===0,'横向泳道图应提示切换为纵向');
  assert(!vertical()&&box(node('node1')).left<box(node('node2')).left,'横向泳道未渲染');
  function clickHeader(id){
    const rect=box(header(id));
    const target=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
    assert(target===header(id),'泳道头部无法点选');
    target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  }
  clickHeader('lane1');clickHeader('lane1');
  const editor=()=>viewer.querySelector('.markdown-node-label-input');
  assert(editor()===document.activeElement&&editor().value==='泳道 1','再次点击泳道应编辑当前名称');
  const lane=header('lane1').getBBox(),field=box(editor()),strip=box(header('lane1'));
  assert(editor().closest('foreignObject').getAttribute('transform')==='rotate(-90 '+[lane.x+lane.width/2,lane.y+lane.height/2].join(' ')+')'&&
    getComputedStyle(editor()).transform==='none'&&
    Math.abs(field.width-strip.width)<1&&Math.abs(field.height-strip.height)<1&&
    Math.abs(field.x+field.width/2-strip.x-strip.width/2)<1&&Math.abs(field.y+field.height/2-strip.y-strip.height/2)<1,
    '横向泳道的名称输入框应由 SVG 旋转并贴合泳道头部');
  editor().value='审核';
  editor().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await settle();await state.queue.drain();
  const renamed=file.source;
  assert(renamed===original.replace('swimlane-beta TB','swimlane-beta LR').replace('泳道 1','审核')&&
    !editor()&&header('lane1').getAttribute('aria-label')==='审核','横向泳道改名应保存并刷新');
  direction.click();await settle();await state.queue.drain();
  assert(file.source===renamed.replace('swimlane-beta LR','swimlane-beta TB')&&vertical()&&direction.value==='LR','切回纵向应恢复泳道布局');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 泳道图方向切换与横向泳道改名'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
