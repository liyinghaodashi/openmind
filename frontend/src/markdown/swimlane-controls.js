import {removeSwimlaneItem} from './remove-swimlane-item.js';
import {edgeLabelInput} from './swimlane-edge-label.js';
import {editSwimlaneLabel,renameSwimlane,renameSwimlaneNode} from './swimlane-label.js';
import {removeSwimlaneConnection} from './remove-swimlane-connection.js';
const svgNamespace='http://www.w3.org/2000/svg';

function insertNode(source,laneId,parse){
  const lines=source.split('\n');
  const declarations=lines.map(line=>/^([ \t]*)subgraph[ \t]+([^\s[;]+)(?:[ \t]*\[.*\])?[ \t]*(?:%%.*)?$/.exec(line));
  const index=declarations.findIndex(match=>match?.[2]===laneId);
  if(index<0||declarations.some((match,i)=>i!==index&&match?.[2]===laneId))return;
  let end=index+1,depth=1;
  for(;end<lines.length;end++){
    if(/^\s*subgraph\s/.test(lines[end]))depth++;
    if(/^\s*end\s*;?\s*(?:%%.*)?$/.test(lines[end])&&--depth===0)break;
  }
  if(end===lines.length)return;
  const diagram=parse(source);
  const members=diagram.subgraphLookup.get(laneId)?.nodes;
  if(!members)return;
  const laneNodes=new Set(members);
  const previous=[...diagram.nodes.keys()].filter(id=>laneNodes.has(id)).at(-1);
  let number=1;
  while(source.includes('node'+number))number++;
  const indent=declarations[index][1]+'  ';
  const id='node'+number;
  const additions=[indent+id+'["节点 '+number+'"]'];
  if(previous)additions.push(indent+previous+' ~~~ '+id);
  lines.splice(end,0,...additions);
  return lines.join('\n');
}

export function createSwimlaneControls(panel,onInsert){
  const overlay=document.createElementNS(svgNamespace,'svg');
  overlay.classList.add('markdown-swimlane-headers');
  const add=document.createElement('button');
  add.type='button';
  add.textContent='新建节点';
  const actions=document.createElement('div');
  actions.className='markdown-lane-actions';
  const deleteItem=document.createElement('button');
  deleteItem.type='button';
  deleteItem.className='markdown-delete-item';
  deleteItem.addEventListener('click',()=>{
    if(selected)onInsert((source,parse)=>removeSwimlaneItem(source,selected,parse),'此项使用了复合语法，请在 Mermaid 源码中删除。');
  });
  actions.addEventListener('keydown',event=>{
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    const buttons=[...actions.querySelectorAll('button:enabled')];
    if(buttons.length<2)return;
    event.preventDefault();
    buttons[1-buttons.indexOf(event.target)]?.focus();
  });
  const newLane=document.createElement('button');
  newLane.type='button';
  newLane.textContent='新建泳道';

  newLane.addEventListener('click',()=>onInsert((source,parse)=>{
    const diagram=parse(source);
    const titles=new Set(diagram.subgraphs.map(group=>group.title));
    let n=1;
    while(diagram.nodes.has('lane'+n)||diagram.subgraphLookup.has('lane'+n)||titles.has('泳道 '+n))n++;
    const separator=source.endsWith('\n')?'':'\n';
    return source+separator+'  subgraph lane'+n+'["泳道 '+n+'"]\n  end\n';
  }));
  const connection=document.createElement('div');
  connection.className='markdown-node-connection';
  const from=document.createElement('span'), arrow=document.createElement('span'), drop=document.createElement('span');
  arrow.textContent='→';
  drop.textContent='拖入目标节点';
  drop.className='markdown-node-drop';
  connection.append(from,arrow,drop);
  let selected,drag,hasDiagram=false,suppressClick=false;
  let cancelEdit,inspected;
  let panelOpen=false;
  const header=document.createElement('div');
  header.className='markdown-connections-header';
  const heading=document.createElement('h2');
  heading.textContent='节点连线';
  const close=document.createElement('button');
  close.type='button';
  close.textContent='×';
  close.setAttribute('aria-label','关闭节点连线面板');
  header.append(heading,close);
  close.addEventListener('click',()=>{
    const focusTarget=overlay.querySelector('[aria-pressed="true"]')||overlay.querySelector('[data-kind="node"]');
    panelOpen=false;
    inspected=undefined;
    select(selected?.kind==='lane'?selected:undefined);
    (focusTarget||actions.querySelector('button'))?.focus();
  });
  function select(item,pointer=false){
    if(item?.kind==='node'){
      if(!panelOpen)panel.toggleAttribute('data-slide-in',pointer);
      panelOpen=true;
      inspected=item;
    }
    if(!panelOpen)panel.removeAttribute('data-slide-in');
    selected=item;
    for(const hit of overlay.children){
      hit.setAttribute('aria-pressed',String(hit.dataset.id===item?.id&&hit.dataset.kind===item?.kind));
    }
    actions.replaceChildren();
    if(inspected){
      const startId=inspected.id;
      from.textContent=inspected.label;
      const rows=[];
      for(const [target,edge] of inspected.targets){
        const label=document.createElement('span');
        label.className='markdown-connected-target';
        label.textContent=target.label;
        const remove=document.createElement('button');
        remove.type='button';
        remove.className='markdown-remove-connection';
        remove.setAttribute('aria-label','删除连接：'+inspected.label+' → '+target.label);
        remove.disabled=add.disabled;
        remove.addEventListener('click',()=>onInsert((source,parse)=>removeSwimlaneConnection(source,startId,target.id,parse),'此连接使用了复合语法，请在 Mermaid 源码中删除。'));
        const row=connection.cloneNode(false);
        row.append(from.cloneNode(true),arrow.cloneNode(true),label,remove);
        row.append(edgeLabelInput(edge,add.disabled,onInsert));
        rows.push(row);
      }
      panel.replaceChildren(header,...rows,connection);
    }else if(panelOpen){
      panel.replaceChildren(header);
      showStatus('选择节点以查看连线');
    }else panel.replaceChildren();
    if(hasDiagram&&item?.kind!=='node')actions.append(item?add:newLane);
    if(item){
      deleteItem.textContent=item.kind==='lane'?'删除泳道':'删除节点';
      actions.append(deleteItem);
    }
  }
  add.addEventListener('click',()=>{if(selected?.kind==='lane')onInsert((source,parse)=>insertNode(source,selected.id,parse))});

  function cancelDrag(){
    if(!drag)return;
    const {hit,pointer,ghost}=drag;
    drag=null;
    if(hit.hasPointerCapture(pointer))hit.releasePointerCapture(pointer);
    ghost?.remove();
    drop.classList.remove('over');
  }
  function overDrop(event){
    return drop.contains(document.elementFromPoint(event.clientX,event.clientY));
  }
  function bindTarget(hit,item){
    hit.addEventListener('pointerdown',event=>{
      suppressClick=false;
      if(drag||add.disabled||!inspected||inspected.id===item.id||event.button!==0||!event.isPrimary)return;
      event.stopPropagation();
      hit.setPointerCapture(event.pointerId);
      drag={hit,pointer:event.pointerId,x:event.clientX,y:event.clientY};
    });
    hit.addEventListener('pointermove',event=>{
      if(drag?.hit!==hit||event.pointerId!==drag.pointer)return;
      if(!drag.ghost){
        if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<4)return;
        drag.ghost=document.createElement('span');
        drag.ghost.className='markdown-node-drag';
        drag.ghost.textContent=item.label;
        document.body.append(drag.ghost);
        suppressClick=true;
      }
      drag.ghost.style.transform='translate('+event.clientX+'px,'+event.clientY+'px)';
      drop.classList.toggle('over',overDrop(event));
    });
    hit.addEventListener('pointerup',event=>{
      if(drag?.hit!==hit||event.pointerId!==drag.pointer)return;
      const connect=drag.ghost&&overDrop(event);
      cancelDrag();
      if(connect){
        const start=inspected.id;
        onInsert((source,parse)=>{
          const diagram=parse(source);
          if(diagram.edges.some(edge=>edge.start===start&&edge.end===item.id&&edge.stroke!=='invisible'))return source;
          const separator=source.endsWith('\n')?'':'\n';
          return source+separator+start+' --> '+item.id+'\n';
        });
      }
    });
    for(const type of ['lostpointercapture','pointercancel']){
      hit.addEventListener(type,event=>{if(drag?.pointer===event.pointerId)cancelDrag()});
    }
  }
  window.addEventListener('blur',cancelDrag);
  function show(geometry){
    cancelEdit?.();
    cancelEdit=undefined;
    cancelDrag();
    hasDiagram=!!geometry;
    if(!geometry)panelOpen=false;
    inspected=geometry?.nodes.find(node=>node.id===inspected?.id);
    overlay.replaceChildren();
    const items=geometry?[...geometry.headers,...geometry.nodes]:[];
    if(geometry)overlay.setAttribute('viewBox',geometry.viewBox);
    for(const item of items){
      const hit=document.createElementNS(svgNamespace,item.tag);
      if(item.attributes){
        for(const [key,value] of Object.entries(item.attributes))hit.setAttribute(key,value);
      }else{
        for(const key of ['x','y','width','height'])hit.setAttribute(key,item[key]);
      }
      hit.dataset.id=item.id;
      hit.dataset.kind=item.kind;
      hit.setAttribute('role','button');
      hit.setAttribute('tabindex','0');
      hit.setAttribute('aria-label',item.label);
      function activate(pointer=false){
        if(item===selected&&!add.disabled){
          const rename=item.kind==='lane'?renameSwimlane:renameSwimlaneNode;
          cancelEdit?.();
          cancelEdit=editSwimlaneLabel(hit,item,value=>onInsert((source,parse)=>rename(source,item.id,value,parse)));
        }else select(item,pointer);
      }
      hit.addEventListener('click',event=>{
        if(!suppressClick||!event.detail)activate(event.detail>0);
        suppressClick=false;
      });
      hit.addEventListener('keydown',event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();activate()}
      });
      if(item.kind==='node')bindTarget(hit,item);
      else hit.addEventListener('pointerdown',()=>{suppressClick=false});
      overlay.append(hit);
    }
    select(items.find(item=>item.id===selected?.id&&item.kind===selected.kind));
  }
  function showStatus(text){
    panelOpen=true;
    if(!panel.contains(header))panel.prepend(header);
    panel.querySelector('[role=status]')?.remove();
    const message=document.createElement('p');
    message.setAttribute('role','status');
    message.textContent=text;
    panel.append(message);
  }
  return {overlay,actions,add,show,showStatus,clearSelection:()=>select(),setReadOnly(value){
    deleteItem.disabled=newLane.disabled=add.disabled=value;
    for(const button of panel.querySelectorAll('.markdown-remove-connection,.markdown-edge-label'))button.disabled=value;
  }};
}
