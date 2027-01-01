import {createTreeControls} from './tree-controls.js';
import {editTree,treeTemplate} from './tree-source.js';
import {editBlock} from './block-source.js';
import {createEventControls} from './event-controls.js';
import {editEventModel,emptyEventModel} from './event-model.js';
import {bindDiagramPan} from './diagram-pan.js';
import {createSwimlaneControls} from './swimlane-controls.js';
import {createMermaidTypePicker} from './mermaid-type-picker.js';
import {bindSplitDivider} from '../workspace/split-view.js';
import {createMermaidPreview,setInlineDiagram} from './mermaid-preview.js';

const blockSelector='[data-type="code-block"]';

function iconButton(label,path){
  const button=document.createElement('button');
  button.type='button';
  button.className='markdown-code-button';
  button.setAttribute('aria-label',label);
  button.innerHTML='<svg aria-hidden="true" viewBox="0 0 16 16"><path d="'+path+'"/></svg>';
  return button;
}

const defaultLanes='  subgraph lane1["泳道 1"]\n  end\n  subgraph lane2["泳道 2"]\n  end';
export const diagramTemplates={
  eventmodeling:emptyEventModel,treeView:treeTemplate,
  swimlane:'swimlane-beta TB\n'+defaultLanes,flowchart:'flowchart TD',block:'block\n  columns 3'};
const emptyDeclaration=/^(?:swimlane-beta|flowchart|graph)(?:[ \t]+(?:TD|TB|LR|RL|BT))?[ \t]*;?$/i;

export function currentType(source){
  const declaration=source.trimStart().replace(/^---[^\S\n]*\n[\s\S]*?\n---(?:\n|$)/,'').replace(/^(?:\s*%%[^\n]*(?:\n|$))*/, '').trimStart();
  if(/^treeView-beta(?=\s|$)/.test(declaration))return 'treeView';
  if(/^eventmodeling(?=\s|$)/i.test(declaration))return 'eventmodeling';
  if(/^swimlane-beta\b/i.test(declaration))return 'swimlane';
  if(/^block(?:-beta)?(?=\s|$)/i.test(declaration))return 'block';
  if(/^(?:flowchart|graph)\b/i.test(declaration))return 'flowchart';
  return '';
}

export function bindCodeViewer(container,editable,replaceSource,exportPng,onViewChange){
  const viewer=document.createElement('section');
  viewer.className='markdown-code-viewer';
  viewer.setAttribute('aria-label','放大的代码块');
  viewer.tabIndex=-1;
  viewer.hidden=true;
  const close=iconButton('收起代码块（Esc）','M1 5h4V1m10 10h-4v4');
  const content=document.createElement('div');
  viewer.append(content);
  container.append(viewer);

  const panes=document.createElement('div');
  panes.className='markdown-mermaid-panes';
  const svgNamespace='http://www.w3.org/2000/svg';
  const diagram=document.createElementNS(svgNamespace,'svg');
  diagram.classList.add('markdown-mermaid-expanded');
  diagram.id='markdown-mermaid-diagram';
  diagram.setAttribute('aria-label','Mermaid 图表');
  let image=document.createElementNS(svgNamespace,'image');
  let pendingImage,hoverUrl;
  diagram.append(image);
  const divider=document.createElement('div');
  divider.className='markdown-mermaid-divider';
  divider.tabIndex=0;
  divider.setAttribute('role','separator');
  divider.setAttribute('aria-label','图表宽度');
  divider.setAttribute('aria-orientation','vertical');
  divider.setAttribute('aria-controls',diagram.id);
  divider.setAttribute('aria-valuemin','15');
  divider.setAttribute('aria-valuemax','85');
  divider.setAttribute('aria-valuenow','75');
  const canvas=document.createElement('div');
  canvas.className='markdown-mermaid-canvas';
  const error=document.createElement('p');
  error.className='markdown-mermaid-error';
  error.setAttribute('role','status');
  const sourcePane=document.createElement('div');
  sourcePane.className='markdown-mermaid-source';
  sourcePane.id='markdown-mermaid-source';
  sourcePane.hidden=true;
  const sourceInput=document.createElement('textarea');
  sourceInput.className='markdown-mermaid-source-input';
  sourceInput.setAttribute('aria-label','Mermaid 原文');
  sourceInput.spellcheck=false;
  sourcePane.append(sourceInput);
  const type=createMermaidTypePicker(changeType);
  const dialog=document.getElementById('mermaid-type-dialog');
  const viewport=document.createElement('div');
  viewport.className='markdown-diagram-viewport';
  const layer=document.createElement('div');
  layer.className='markdown-diagram-layer';
  layer.append(diagram);
  viewport.append(layer);
  const zoomControls=document.createElement('div');
  zoomControls.className='markdown-diagram-zoom';
  zoomControls.setAttribute('role','group');
  zoomControls.setAttribute('aria-label','图表视图');
  const zoomOut=iconButton('缩小','M3 8h10');
  const zoomIn=iconButton('放大','M3 8h10M8 3v10');
  const resetButton=iconButton('复位','M3 2v4h4M3 6a5.5 5.5 0 1 1-.2 4');
  const exportButton=iconButton('导出为 PNG','M8 10V2m-3 3 3-3 3 3M2 9v4h12V9');
  exportButton.title='导出为 PNG';
  exportButton.addEventListener('click',async()=>{
    const url=previews.get(active)?.url;
    if(!url||exportButton.disabled)return;
    exportButton.disabled=true;
    try{await exportPng(url)}finally{exportButton.disabled=false}
  });
  zoomControls.append(zoomOut,zoomIn,resetButton);
  function navigateViewControls(event){
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    const buttons=[...event.currentTarget.querySelectorAll('button:enabled')].filter(button=>button.getClientRects().length);
    const step=event.key==='ArrowRight'?1:-1;
    event.preventDefault();
    buttons[(buttons.indexOf(event.target)+step+buttons.length)%buttons.length].focus();
  }
  const toolbar=document.createElement('div');
  toolbar.className='markdown-mermaid-toolbar';
  canvas.append(viewport,error,sourcePane);
  const resetView=bindDiagramPan(viewer,viewport,layer,zoomOut,zoomIn,resetButton);
  const panel=document.createElement('div');
  panel.className='markdown-mermaid-panel';
  const lanes=createSwimlaneControls(panel,(insert,errorText)=>{
    const body=active?.querySelector('pre code');
    if(!body||editable.getAttribute('aria-readonly')==='true')return;
    const source=body.textContent.replaceAll('\u200b','');
    if(previews.get(active)?.source!==source)return;
    const next=insert(source,renderer.parse);
    if(next==null){
      if(errorText!==null)lanes.showStatus(errorText||'无法定位泳道。请在源码中用独立一行的 subgraph ID 声明泳道。');
      return;
    }
    if(next===source)return;
    applyEdit(body,next);
  },previewEdgeDeletion,action=>{
    const preview=previews.get(active);
    if(!preview||pendingImage||sourceOpen||preview.source!==blockSource())return;
    const next=editBlock(preview.source,renderer.parse,action);
    if(!next||next===preview.source)return;
    const plan=prepareBlockPreview(next,action.id);
    if(!plan)return;
    return {...plan,commit(){
      const body=active?.querySelector('pre code');
      if(body&&!sourceOpen&&previews.get(active)===preview&&blockSource()===preview.source&&editable.getAttribute('aria-readonly')!=='true')applyEdit(body,next);
    }};
  });
  function previewEdgeDeletion(edgeIds){
    const preview=previews.get(active);
    if(hoverUrl){
      if(image.getAttribute('href')===hoverUrl && preview?.url)image.setAttribute('href',preview.url);
      URL.revokeObjectURL(hoverUrl);
      hoverUrl=undefined;
    }
    if(edgeIds && !sourceOpen && !pendingImage && preview?.geometry){
      hoverUrl=preview.deletionPreview(edgeIds);
      image.setAttribute('href',hoverUrl);
    }
  }
  viewport.addEventListener('click',event=>{
    if(!previews.get(active)?.tree&&!previews.get(active)?.cards&&!event.target.closest('[data-kind]'))lanes.clearSelection();
  });
  const events=createEventControls(panel,(preview,change)=>{
    const body=active?.querySelector('pre code');
    if(!body||editable.getAttribute('aria-readonly')==='true'||previews.get(active)!==preview||preview.source!==blockSource()){
      throw Error('图表已变化，请重新打开卡片。');
    }
    const next=editEventModel(preview.source,renderer.parse,change);
    if(next!==preview.source)applyEdit(body,next);
  });
  const tree=createTreeControls(panel,(preview,change)=>{
    const body=active?.querySelector('pre code');
    if(!body||sourceOpen||editable.getAttribute('aria-readonly')==='true'||
      previews.get(active)!==preview||preview.source!==blockSource())throw Error('图表已变化，请重新选择节点。');
    const {next,selected}=editTree(preview.source,renderer.parse,change);
    if(next===preview.source)return;
    applyEdit(body,next);
    if(blockSource()!==next)throw Error('节点未写入，请重试。');
    return {preview:previews.get(active),selected};
  });
  diagram.append(lanes.overlay,events.overlay,tree.overlay);
  const viewControls=document.createElement('div');
  viewControls.className='markdown-diagram-view-controls';
  viewControls.addEventListener('keydown',navigateViewControls);
  viewControls.append(lanes.direction,zoomControls);
  toolbar.append(type.element,lanes.actions,viewControls,exportButton,close);
  panes.append(toolbar,canvas,divider,panel);
  const stopResize=bindSplitDivider(divider,canvas);

  function expandButton(block){
    return block?.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.firstElementChild;
  }
  const undoHistory=new WeakMap();
  function applyEdit(body,next){
    const block=active;
    const before=body.textContent;
    if(before===next)return;
    replaceSource(body,next);
    if(body.textContent!==next)return;
    const history=undoHistory.get(block)??[];
    if(history.at(-1)?.after!==before)history.length=0;
    history.push({before,after:next});
    if(history.length>100)history.shift();
    undoHistory.set(block,history);
    updatePreview(block);
  }
  function undoEdit(){
    const block=active;
    const body=block.querySelector('pre code');
    const history=undoHistory.get(block);
    const last=history?.at(-1);
    if(!last||!body||editable.getAttribute('aria-readonly')==='true')return;
    if(body.textContent!==last.after){undoHistory.delete(block);return}
    replaceSource(body,last.before);
    if(body.textContent!==last.before)return;
    if(sourceOpen)sourceInput.value=last.before.replaceAll('\u200b','');
    history.pop();
    updatePreview(block);
  }
  const previews=new Map();
  let active,frame,renderer,loading,sourceOpen=false,sourceTimer=0;
  function clearPreview(block){
    const preview=previews.get(block);
    if(preview?.url)URL.revokeObjectURL(preview.url);
    if(preview?.inlineUrl)URL.revokeObjectURL(preview.inlineUrl);
    previews.delete(block);
    block.removeAttribute('data-mermaid-preview');
    block.style.removeProperty('--mermaid-image');
    block.style.removeProperty('--mermaid-width');
    block.style.removeProperty('--mermaid-ratio');
  }
  function updatePreview(block){
    if(!renderer){
      loading??=import('../vendor/pele/pele.js').then(module=>{renderer=module;schedule()});
      return;
    }
    const source=block.querySelector('pre code')?.textContent.replaceAll('\u200b','')||'';
    if(previews.get(block)?.source===source)return;
    clearPreview(block);
    const preview=createMermaidPreview(renderer,source);
    previews.set(block,preview);
    if(preview.url)setInlineDiagram(block,preview.inlineUrl??preview.url,preview.size);
    block.dataset.mermaidPreview=preview.url?'ready':'error';
    if(block===active)refreshDiagram(block,preview);
  }
  function cancelPendingImage(){
    pendingImage?.remove();
    pendingImage=null;
  }
  function refreshDiagram(block,preview){
    cancelPendingImage();
    if(!preview.url||!image.hasAttribute('href')){
      showDiagram(preview);
      return;
    }
    const next=document.createElementNS(svgNamespace,'image');
    pendingImage=next;
    next.setAttribute('visibility','hidden');
    function finish(loaded){
      if(next!==pendingImage)return;
      if(active!==block||previews.get(block)!==preview){cancelPendingImage();return}
      if(loaded){
        image.remove();
        image=next;
        image.removeAttribute('visibility');
      }else next.remove();
      pendingImage=null;
      showDiagram(preview);
    }
    next.addEventListener('load',()=>finish(true),{once:true});
    next.addEventListener('error',()=>finish(false),{once:true});
    image.after(next);
    next.setAttribute('href',preview.url);
  }
  function prepareBlockPreview(source,id){
    const {geometry,blob}=createMermaidPreview(renderer,source,{dragPreview:true});
    const node=geometry?.nodes.find(item=>item.id===id)??geometry?.groups.find(item=>item.id===id);
    if(!node)return;
    const probe=layer.cloneNode(false),svg=diagram.cloneNode(false);
    probe.style.visibility='hidden';
    probe.setAttribute('aria-hidden','true');
    svg.removeAttribute('id');
    svg.setAttribute('viewBox',geometry.viewBox);
    setLayerSize(probe,geometry.viewBox);
    const shape=document.createElementNS(svgNamespace,node.tag);
    for(const [key,value] of Object.entries(node.attributes))shape.setAttribute(key,value);
    svg.append(shape);
    probe.append(svg);
    viewport.append(probe);
    const rect=shape.getBoundingClientRect();
    probe.remove();
    if(!rect.width||!rect.height)return;
    const picture=document.createElement('img');
    picture.className='markdown-mermaid-expanded';
    picture.alt='';
    const url=URL.createObjectURL(blob);
    picture.onload=()=>probe.classList.add('ready');
    picture.src=url;
    probe.replaceChildren(picture);
    probe.classList.add('markdown-block-preview');
    probe.style.removeProperty('visibility');
    return {rect,preview:probe,dispose:()=>URL.revokeObjectURL(url)};
  }
  function setLayerSize(element,viewBox){
    const [, , width,height]=viewBox.split(/\s+/).map(Number);
    element.style.setProperty('--flow-width',width+'px');
    element.style.setProperty('--flow-height',height+'px');
  }
  function sizeDiagram(preview){
    if(preview.tree||['flowchart','block'].includes(preview.geometry?.type)){
      setLayerSize(layer,preview.tree?.viewBox??preview.geometry.viewBox);
    }else{
      layer.style.removeProperty('--flow-width');
      layer.style.removeProperty('--flow-height');
    }
    const viewBox=preview.geometry?.viewBox??preview.cardViewBox??preview.tree?.viewBox;
    if(viewBox){
      diagram.setAttribute('viewBox',viewBox);
      const [x,y,width,height]=viewBox.split(/\s+/);
      for(const [key,value] of Object.entries({x,y,width,height}))image.setAttribute(key,value);
    }else{
      diagram.removeAttribute('viewBox');
      image.removeAttribute('x');
      image.removeAttribute('y');
      image.setAttribute('width','100%');
      image.setAttribute('height','100%');
    }
  }
  function blockSource(block=active){
    return block?.querySelector('pre code')?.textContent.replaceAll('\u200b','')||'';
  }
  function syncView(preview){
    const ready=!!preview?.url;
    sourcePane.hidden=!sourceOpen;
    viewport.hidden=sourceOpen||!ready;
    error.hidden=sourceOpen||ready;
    viewControls.hidden=sourceOpen||!ready;
    zoomControls.hidden=exportButton.hidden=sourceOpen||!ready;
    type.element.hidden=sourceOpen;
    lanes.actions.hidden=sourceOpen||!!preview?.cards||!!preview?.tree;
    lanes.direction.hidden=sourceOpen||!preview?.geometry?.type||preview.geometry.type==='block';
    panel.hidden=divider.hidden=sourceOpen&&!panel.hasChildNodes();
    panel.inert=sourceOpen;
  }
  function showDiagram(preview){
    if(!tree.isShowing(preview)){
      lanes.show(preview.geometry,panel.hasChildNodes());
      events.show(preview);
      tree.show(preview);
    }
    sizeDiagram(preview);
    type.setValue(currentType(preview.source));
    type.trigger.disabled=editable.getAttribute('aria-readonly')==='true';
    lanes.setReadOnly(type.trigger.disabled);
    events.setReadOnly(type.trigger.disabled);
    tree.setReadOnly(type.trigger.disabled);
    sourceInput.readOnly=type.trigger.disabled;
    if(!preview.url)image.removeAttribute('href');
    else if(image.getAttribute('href')!==preview.url)image.setAttribute('href',preview.url);
    error.textContent=preview.error?'Mermaid 语法错误：'+preview.error:'';
    if(sourceOpen&&!sourceTimer&&sourceInput.value!==blockSource())sourceInput.value=blockSource();
    syncView(preview);
  }
  function flushSourceEdit(){
    if(!sourceTimer)return;
    clearTimeout(sourceTimer);sourceTimer=0;
    const body=active?.querySelector('pre code');
    if(!sourceOpen||!body||sourceInput.value===blockSource(active))return;
    applyEdit(body,sourceInput.value);
  }
  function showSource(next){
    if(!active||sourceOpen===next||(next&&!tree.canLeave()))return;
    if(next){
      lanes.cancelBlockDrag();
      previewEdgeDeletion();
      sourceOpen=true;
      sourceInput.value=blockSource(active);
      syncView(previews.get(active));
      sourceInput.focus({preventScroll:true});
      sourceInput.setSelectionRange(0,0);
    }else{
      flushSourceEdit();
      sourceOpen=false;
      syncView(previews.get(active));
    }
    onViewChange();
  }
  sourceInput.addEventListener('input',()=>{
    clearTimeout(sourceTimer);
    sourceTimer=setTimeout(flushSourceEdit,300);
  });
  function dismiss(restoreFocus=false){
    if(!active||(restoreFocus&&!tree.canLeave()))return;
    flushSourceEdit();
    clearTimeout(sourceTimer);sourceTimer=0;
    const button=expandButton(active);
    if(dialog.open)dialog.close('cancel');
    type.close();
    stopResize();
    cancelPendingImage();
    resetView();
    lanes.show();
    events.show();
    tree.show();
    image.removeAttribute('href');
    sourceOpen=false;
    sourcePane.hidden=true;
    active=null;
    viewer.hidden=true;
    editable.inert=false;
    content.replaceChildren();
    onViewChange();
    if(restoreFocus)button?.focus({preventScroll:true});
  }
  function open(block){
    const body=block.querySelector('pre code');
    if(!body)return;
    active=block;
    content.replaceChildren(panes);
    showDiagram(previews.get(block));
    viewer.hidden=false;
    editable.inert=true;
    onViewChange();
    close.focus({preventScroll:true});
  }
  let caretBlock;
  function syncCaret(){
    const selection=window.getSelection();
    const node=selection?.isCollapsed&&selection.focusNode;
    const element=node?.nodeType===Node.ELEMENT_NODE?node:node?.parentElement;
    const next=editable.contains(document.activeElement)&&editable.contains(element||null)
      ?element.closest(blockSelector):null;
    if(next===caretBlock)return;
    caretBlock?.removeAttribute('data-code-caret');
    caretBlock=next;
    caretBlock?.setAttribute('data-code-caret','');
    schedule();
  }
  document.addEventListener('selectionchange',syncCaret);
  editable.addEventListener('focusin',syncCaret);
  editable.addEventListener('focusout',event=>{
    if(editable.contains(event.relatedTarget))return;
    caretBlock?.removeAttribute('data-code-caret');
    caretBlock=null;
    schedule();
  });
  function layout(){
    frame=0;
    if(active&&(!editable.contains(active)||container.clientHeight===0))dismiss();
    if(active){
      type.trigger.disabled=editable.getAttribute('aria-readonly')==='true';
      lanes.setReadOnly(type.trigger.disabled);
      events.setReadOnly(type.trigger.disabled);
      tree.setReadOnly(type.trigger.disabled);
      sourceInput.readOnly=type.trigger.disabled;
    }
    for(const block of previews.keys()){
      if(!editable.contains(block))clearPreview(block);
    }
    for(const block of editable.querySelectorAll(blockSelector)){
      const field=block.querySelector('[data-type="code-block-info"]');
      const language=field?.textContent.replaceAll('\u200b','').trim().toLowerCase();
      if(language!=='mermaid'&&language!=='map'){
        if(previews.has(block)||block.hasAttribute('data-mermaid-preview'))clearPreview(block);
        continue;
      }
      updatePreview(block);
      if(!renderer||expandButton(block))continue;
      const marker=block.querySelector('[data-type="code-block-close-marker"]');
      if(!marker)continue;
      const button=iconButton('放大代码块','M6 2H2v4m0-4 4 4m4 8h4v-4m0 4-4-4');
      button.part.add('expand-button');
      button.firstElementChild.part.add('expand-icon');
      button.addEventListener('mousedown',event=>event.preventDefault());
      button.addEventListener('keydown',event=>event.stopPropagation());
      button.addEventListener('keyup',event=>event.stopPropagation());
      button.addEventListener('click',event=>{event.stopPropagation();open(block)});
      marker.contentEditable='false';
      marker.attachShadow({mode:'open'}).append(button);
    }
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(layout)}
  async function changeType(target){
    const block=active,body=block?.querySelector('pre code');
    if(!body)return;
    const source=body.textContent;
    const original=source.replaceAll('\u200b','').trim();
    if(!Object.hasOwn(diagramTemplates,target)||type.trigger.disabled||dialog.open)return;
    const sameType=currentType(original)===target;
    if(sameType&&/^block(?:-beta)?$/i.test(original)){
      applyEdit(body,original+'\n  columns 3\n');
      return;
    }
    const emptyEvent=/^eventmodeling$/i.test(original);
    if(sameType&&emptyEvent){
      applyEdit(body,diagramTemplates.eventmodeling+'\n');
      return;
    }
    const headerOnly=original==='treeView-beta'||emptyEvent||emptyDeclaration.test(original);
    if(sameType&&!(target==='swimlane'&&headerOnly))return;
    if(!tree.canLeave())return;
    if(original&&!headerOnly&&original!==diagramTemplates.swimlane&&original!==emptyEventModel){
      dialog.returnValue='cancel';
      const result=new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue),{once:true}));
      dialog.showModal();
      if(await result!=='switch')return;
    }
    if(active!==block||!editable.contains(body)||body.textContent!==source)return;
    const template=sameType?original+'\n'+defaultLanes:diagramTemplates[target];
    resetView();
    applyEdit(body,template+'\n');
  }
  dialog.addEventListener('keydown',event=>{
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    event.preventDefault();
    const buttons=dialog.querySelectorAll('button');
    (document.activeElement===buttons[0]?buttons[1]:buttons[0]).focus();
  });
  close.addEventListener('click',()=>dismiss(true));
  document.addEventListener('keydown',event=>{
    if(!active||event.defaultPrevented||event.isComposing||event.keyCode===229||
      event.ctrlKey||event.altKey||event.shiftKey||dialog.open)return;
    if(event.target!==document.body&&!viewer.contains(event.target))return;
    if(event.target.closest('input,textarea,[contenteditable]'))return;
    if(event.metaKey&&event.key.toLowerCase()==='z'){
      event.preventDefault();
      if(!event.repeat&&tree.canLeave())undoEdit();
      return;
    }
    if(event.metaKey||sourceOpen||!type.element.querySelector('[role=listbox]').hidden)return;
    const preview=previews.get(active);
    if(preview?.tree&&tree.isShowing(preview)){
      if(event.target===viewer||event.target===document.body||viewport.contains(event.target))tree.handleShortcut(event);
      return;
    }
    if(event.key!=='Tab'||!preview?.geometry||event.target.closest('.markdown-lane-actions .markdown-mermaid-type,.markdown-flow-position,.markdown-flow-color'))return;
    event.preventDefault();
    if(!event.repeat)lanes.addNode(true);
  });
  viewer.addEventListener('keydown',event=>{
    if(event.key==='Delete'||event.key==='Backspace'){
      if(sourceOpen||event.defaultPrevented||event.repeat||event.isComposing||event.keyCode===229||
        event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||!type.element.querySelector('[role=listbox]').hidden||
        event.target.closest('input,textarea,.markdown-mermaid-type,[contenteditable]'))return;
      if(lanes.deleteSelectedItem()){event.preventDefault();event.stopPropagation()}
    }
    if(event.key==='Escape'&&!event.isComposing&&event.keyCode!==229){event.preventDefault();event.stopPropagation();dismiss(true)}
  });
  new MutationObserver(schedule).observe(editable,{subtree:true,childList:true,characterData:true,attributes:true});
  new ResizeObserver(schedule).observe(container);
  schedule();
  return {dismiss,showSource,get isOpen(){return !!active},get sourceOpen(){return sourceOpen}};
}
