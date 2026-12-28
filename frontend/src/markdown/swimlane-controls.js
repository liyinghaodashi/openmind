import {colorControl} from './flowchart-color.js';
import {moveToSection,removeSection,sectionEditor} from './flowchart-section.js';
import {createBlockDrag} from './block-drag.js';
import {arrangementControl,compactNodeLabel,positionControl} from './flowchart-position.js';
import {createFlowchartControls} from './flowchart-controls.js';
import {createBlockControls} from './block-controls.js';
import {removeSwimlaneItem} from './remove-swimlane-item.js';
import {edgeLabelInput,toggleEdgeDirection} from './swimlane-edge-label.js';
import {editSwimlaneLabel,renameSwimlane,renameSwimlaneNode} from './swimlane-label.js';
import {removeSwimlaneConnection} from './remove-swimlane-connection.js';
const svgNamespace='http://www.w3.org/2000/svg';

function insertNode(source,laneId,diagram,parentId){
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
  if(parentId){
    if(lines.at(-1)==='')lines.pop();
    lines.push(parentId+' --> '+id,'');
  }
  return lines.join('\n');
}

export function createSwimlaneControls(panel,onInsert,onEdgeHover,prepareMove){
  const flow=createFlowchartControls(onInsert);
  const block=createBlockControls(onInsert);
  let diagram;
  const overlay=document.createElementNS(svgNamespace,'g');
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
    if(selected&&diagram?.type==='block')return block.edit({type:'remove',id:selected.id});
    if(selected)onInsert((source,parse)=>removeSwimlaneItem(source,selected,parse),'此项使用了复合语法，请在 Mermaid 源码中删除。');
  });
  actions.addEventListener('keydown',event=>{
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    const buttons=[...actions.querySelectorAll('button:enabled:not([role=option])')];
    if(buttons.length<2)return;
    event.preventDefault();
    const step=event.key==='ArrowRight'?1:-1;
    buttons[(buttons.indexOf(event.target)+step+buttons.length)%buttons.length].focus();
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
  const blockDrag=createBlockDrag(overlay,prepareMove,()=>{suppressClick=true});
  let cancelEdit,inspected;
  let panelOpen=false;
  const heading=document.createElement('h2');
  heading.textContent='节点连线';
  function setConnectionLabel(element,label){
    const text=diagram.type==='flowchart'?compactNodeLabel(label):label;
    element.textContent=text;
    if(text===label)element.removeAttribute('title');
    else element.title=label;
  }
  function select(item,pointer=false){
    onEdgeHover();
    if(item?.kind==='node'||item?.kind==='group'){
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
    if(diagram?.type==='block'){
      panel.replaceChildren();
      if(inspected?.kind==='group'){
        showStatus(inspected.label+' · '+inspected.childCount+' 个子块');
        panel.append(block.layoutControls(diagram,inspected,add.disabled));
      }
      else if(inspected)panel.append(block.layoutControls(diagram,inspected,add.disabled));
      else if(panelOpen)showStatus('选择节点以调整布局');
    }else if(!diagram){
      panel.replaceChildren();
      if(panelOpen)showStatus('当前图表暂无可用操作');
    }else if(diagram.type==='flowchart'&&inspected?.kind==='group'){
      panel.replaceChildren(...sectionEditor(inspected,add.disabled,onInsert),
        colorControl(inspected,onInsert,add.disabled));
      const position=positionControl(diagram,inspected,onInsert,add.disabled);
      if(position)panel.append(position);
      panel.append(arrangementControl(diagram,inspected,onInsert,add.disabled));
    }else if(inspected){
      const startId=inspected.id;
      setConnectionLabel(from,inspected.label);
      const rows=[];
      for(const edge of inspected.targets.values()){
        const target=edge.target;
        const label=document.createElement('span');
        label.className='markdown-connected-target';
        setConnectionLabel(label,target.label);
        let direction=arrow.cloneNode(true);
        if(diagram.type==='flowchart'&&['arrow_point','double_arrow_point'].includes(edge.type)){
          const both=edge.type==='double_arrow_point';
          direction=document.createElement('button');
          direction.type='button';
          direction.className='markdown-edge-direction';
          direction.value=edge.id;
          direction.disabled=add.disabled;
          direction.textContent=both?'↔':'→';
          direction.title=both?'切换为单向箭头':'切换为双向箭头';
          direction.setAttribute('aria-label',direction.title+'：'+inspected.label+'、'+target.label);
          direction.addEventListener('click',()=>onInsert(
            (source,parse)=>toggleEdgeDirection(source,edge,parse),
            '此连接使用了复合语法，请在 Mermaid 源码中修改箭头。'
          ));
        }
        const remove=document.createElement('button');
        remove.type='button';
        remove.className='markdown-remove-connection';
        remove.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"/></svg>';
        remove.setAttribute('aria-label','删除连接：'+inspected.label+' '+direction.textContent+' '+target.label);
        remove.disabled=add.disabled;
        remove.addEventListener('pointerenter',event=>{
          if(!remove.disabled&&event.pointerType!=='touch')onEdgeHover(edge.edgeIds);
        });
        remove.addEventListener('pointerleave',()=>onEdgeHover());
        remove.addEventListener('click',()=>{
          onInsert((source,parse)=>removeSwimlaneConnection(source,startId,target.id,parse,diagram.type==='flowchart'?edge.id:undefined),'此连接使用了复合语法，请在 Mermaid 源码中删除。');
        });
        const card=connection.cloneNode(false);
        card.append(from.cloneNode(true),direction,label,edgeLabelInput(edge,add.disabled,onInsert));
        const row=document.createElement('div');
        row.className='markdown-connection-row';
        row.append(card,remove);
        rows.push(row);
      }
      panel.replaceChildren(heading,...rows,connection);
      if(diagram.type==='flowchart')panel.append(colorControl(inspected,onInsert,add.disabled));
      const position=positionControl(diagram,inspected,onInsert,add.disabled);
      if(position)panel.append(position);
    }else if(panelOpen){
      panel.replaceChildren(heading);
      showStatus('选择节点以查看连线');
    }else panel.replaceChildren();
    if(diagram?.type==='flowchart')flow.show(actions,item,add,diagram.direction);
    else if(diagram?.type==='block')block.show(actions,item?.kind==='node'?item:undefined,add);
    else if(hasDiagram&&item?.kind!=='node')actions.append(item?add:newLane);
    if(diagram?.type==='block'&&item?.kind==='group'&&!item.childCount){
      deleteItem.textContent='删除空容器';
      actions.append(deleteItem);
    }else if(item&&item.kind!=='group'){
      deleteItem.textContent=item.kind==='lane'?'删除泳道':'删除节点';
      actions.append(deleteItem);
    }
  }
  function addNode(fromTab=false){
    if(add.disabled)return;
    if(diagram?.type==='block')return block.edit({type:'add',parentId:fromTab&&selected?.kind==='group'?selected.id:undefined});
    const parentId=fromTab&&selected?.kind==='node'?selected.id:undefined;
    if(diagram?.type==='flowchart'){
      onInsert((source,parse)=>flow.insert(source,parse,parentId));
    }else if(selected?.kind==='lane'||parentId){
      onInsert((source,parse)=>{
        const model=parse(source);
        const laneId=parentId?model.subgraphs.find(lane=>lane.nodes.includes(parentId))?.id:selected.id;
        if(!laneId)return flow.insert(source,parse,parentId);
        return insertNode(source,laneId,model,parentId);
      },fromTab?null:undefined);
    }
  }
  add.addEventListener('click',()=>addNode());

  function cancelDrag(){
    if(!drag)return;
    const {hit,pointer,ghost,target}=drag;
    drag=null;
    if(hit.hasPointerCapture(pointer))hit.releasePointerCapture(pointer);
    ghost?.remove();
    target?.classList.remove('connection-target');
    drop.classList.remove('over');
  }
  function overDrop(event){
    return drop.contains(document.elementFromPoint(event.clientX,event.clientY));
  }
  function targetAt(event){
    const hit=document.elementFromPoint(event.clientX,event.clientY);
    return hit?.parentNode===overlay&&(hit.dataset.kind==='node'||diagram.type==='flowchart'&&hit.dataset.kind==='group')&&hit!==drag.hit?hit:null;
  }
  function bindTarget(hit,item){
    hit.addEventListener('pointerdown',event=>{
      suppressClick=false;
      const direct=selected===item;
      if(drag||add.disabled||inspected?.kind!=='node'||(!direct&&inspected===item)||event.button!==0||!event.isPrimary)return;
      event.stopPropagation();
      hit.setPointerCapture(event.pointerId);
      drag={hit,direct,start:inspected.id,pointer:event.pointerId,x:event.clientX,y:event.clientY};
    });
    hit.addEventListener('pointermove',event=>{
      if(drag?.hit!==hit||event.pointerId!==drag.pointer)return;
      if(!drag.ghost){
        if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<4)return;
        if(drag.direct){
          const line=document.createElementNS(svgNamespace,'line');
          const start=new DOMPoint(drag.x,drag.y).matrixTransform(overlay.getScreenCTM().inverse());
          line.setAttribute('x1',start.x);
          line.setAttribute('y1',start.y);
          line.classList.add('markdown-connection-preview');
          overlay.prepend(line);
          drag.ghost=line;
        }else{
          drag.ghost=document.createElement('span');
          drag.ghost.className='markdown-node-drag';
          drag.ghost.textContent=item.label;
          document.body.append(drag.ghost);
        }
        suppressClick=true;
      }
      if(drag.direct){
        const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(overlay.getScreenCTM().inverse());
        drag.ghost.setAttribute('x2',point.x);
        drag.ghost.setAttribute('y2',point.y);
        drag.target?.classList.remove('connection-target');
        drag.target=targetAt(event);
        drag.target?.classList.add('connection-target');
      }else{
        drag.ghost.style.transform='translate('+event.clientX+'px,'+event.clientY+'px)';
        drop.classList.toggle('over',overDrop(event));
      }
    });
    hit.addEventListener('pointerup',event=>{
      if(drag?.hit!==hit||event.pointerId!==drag.pointer)return;
      const start=drag.start;
      const target=drag.direct?targetAt(event):null;
      const end=drag.direct?target?.dataset.id:(overDrop(event)?item.id:null);
      const connect=drag.ghost&&end;
      cancelDrag();
      if(connect&&target?.dataset.kind==='group'){
        onInsert((source,parse)=>moveToSection(source,start,end,parse),'无法安全移动此节点，请在 Mermaid 源码中调整分区。');
      }else if(connect){
        onInsert((source,parse)=>{
          const diagram=parse(source);
          if(diagram.edges.some(edge=>edge.start===start&&edge.end===end&&edge.stroke!=='invisible'))return source;
          const separator=source.endsWith('\n')?'':'\n';
          return source+separator+start+' --> '+end+'\n';
        });
      }
    });
    for(const type of ['lostpointercapture','pointercancel']){
      hit.addEventListener(type,event=>{if(drag?.pointer===event.pointerId)cancelDrag()});
    }
  }
  window.addEventListener('blur',cancelDrag);
  function positionHit(hit,item){
    const {x,y,width,height}=item;
    for(const [key,value] of Object.entries(item.attributes||{x,y,width,height}))hit.setAttribute(key,value);
  }
  function show(geometry,keepOpen=false){
    const activePicker=actions.contains(document.activeElement)&&document.activeElement.getAttribute('aria-controls');
    const focusedControl=document.activeElement.closest('.markdown-block-layout button');
    const focusedDirection=document.activeElement.closest('.markdown-edge-direction');
    const focusedColor=document.activeElement.closest('.markdown-flow-color button');
    const focusedPicker=panel.contains(document.activeElement)&&document.activeElement.closest('.markdown-flow-position')?.querySelector('[aria-haspopup=listbox]')?.getAttribute('aria-controls');
    cancelEdit?.();
    cancelEdit=undefined;
    cancelDrag();
    blockDrag.cancel();
    if(diagram?.type!==geometry?.type)inspected=selected=undefined;
    panelOpen=keepOpen;
    diagram=geometry;
    hasDiagram=!!geometry;
    if(geometry?.type==='swimlane')flow.setDirection(geometry.direction,'TB');
    const items=geometry?[...geometry.headers,...geometry.groups,...geometry.nodes]:[];
    inspected=items.find(item=>item.id===inspected?.id&&item.kind===inspected.kind);
    overlay.replaceChildren();
    for(const item of items){
      const hit=document.createElementNS(svgNamespace,item.tag);
      positionHit(hit,item);
      hit.dataset.id=item.id;
      hit.dataset.kind=item.kind;
      if(item.kind==='group'&&/^#[\da-f]{8}$/i.test(item.stroke))hit.style.setProperty('--section-stroke',item.stroke);
      if(diagram.type==='block')hit.classList.add('block-node');
      hit.setAttribute('role','button');
      hit.setAttribute('tabindex','0');
      hit.setAttribute('aria-label',item.label);
      function activate(pointer=false){
        if(item===selected&&item.kind!=='group'&&!add.disabled){
          const rename=item.kind==='lane'?renameSwimlane:renameSwimlaneNode;
          cancelEdit?.();
          cancelEdit=editSwimlaneLabel(hit,item,value=>{
            if(diagram?.type==='block')return block.edit({type:'rename',id:item.id,label:value});
            onInsert((source,parse)=>rename(source,item.id,value,parse));
          },diagram?.direction);
        }else{
          select(item,pointer);
          if(item.kind!=='lane')hit.focus({preventScroll:true});
        }
      }
      hit.addEventListener('click',event=>{
        if(!suppressClick||!event.detail)activate(event.detail>0);
        suppressClick=false;
      });
      hit.addEventListener('keydown',event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();activate()}
      });
      if(item.kind==='node'&&diagram.type!=='block')bindTarget(hit,item);
      else hit.addEventListener('pointerdown',event=>{
        suppressClick=false;
        if(diagram.type==='block'&&selected===item&&!add.disabled&&!overlay.querySelector('foreignObject'))blockDrag.start(event,hit,item,diagram);
      });
      overlay.append(hit);
    }
    select(items.find(item=>item.id===selected?.id&&item.kind===selected.kind));
    if(activePicker)actions.querySelector('[aria-controls="'+activePicker+'"]')?.focus({preventScroll:true});
    if(focusedDirection)panel.querySelector('.markdown-edge-direction[value="'+CSS.escape(focusedDirection.value)+'"]')?.focus({preventScroll:true});
    else if(focusedColor)panel.querySelector('.markdown-flow-color [value="'+focusedColor.value+'"]')?.focus({preventScroll:true});
    else if(focusedControl){
      const menu=focusedControl.getAttribute('aria-controls');
      const control=menu?panel.querySelector('[aria-controls="'+menu+'"]'):panel.querySelector('.markdown-block-directions [value="'+focusedControl.value+'"]');
      (control||panel.querySelector('[aria-controls="block-column-options"]'))?.focus({preventScroll:true});
    }else if(focusedPicker)panel.querySelector('[aria-controls="'+focusedPicker+'"]')?.focus({preventScroll:true});
  }
  function showStatus(text){
    panelOpen=true;
    if(diagram&&diagram.type!=='block'&&inspected?.kind!=='group'&&!panel.contains(heading))panel.prepend(heading);
    panel.querySelector('[role=status]')?.remove();
    const message=document.createElement('p');
    message.setAttribute('role','status');
    message.textContent=text;
    panel.append(message);
  }
  return {overlay,actions,cancelBlockDrag:blockDrag.cancel,direction:flow.direction,addNode,show,showStatus,clearSelection:()=>select(),deleteSelectedItem(){
    if(deleteItem.disabled)return false;
    if(diagram?.type==='flowchart'&&selected?.kind==='group'){
      const id=selected.id;
      onInsert((source,parse)=>removeSection(source,id,parse),'无法安全移除此分区，请在 Mermaid 源码中处理。');
      return true;
    }
    const emptyGroup=diagram?.type==='block'&&selected?.kind==='group'&&!selected.childCount;
    if(selected?.kind!=='node'&&!emptyGroup)return false;
    deleteItem.click();
    return true;
  },setReadOnly(value){
    if(value){blockDrag.cancel();onEdgeHover()}
    flow.setReadOnly(value);
    for(const button of actions.querySelectorAll('.markdown-mermaid-type button'))button.disabled=value;
    deleteItem.disabled=newLane.disabled=add.disabled=value;
    for(const button of panel.querySelectorAll('.markdown-remove-connection,.markdown-edge-label,.markdown-section-name,.markdown-flow-color button,.markdown-flow-position button'))button.disabled=value;
    panel.querySelector('.markdown-block-layout')?.setReadOnly(value);
  }};
}
