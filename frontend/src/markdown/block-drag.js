const hints={nest:'放入容器',above:'插入上方',below:'插入下方',left:'插入左侧',right:'插入右侧'};

function dropSide(x,y){
  const dx=x-.5,dy=y-.5;
  if(Math.max(Math.abs(dx),Math.abs(dy))<=.25)return 'nest';
  if(Math.abs(dx)>Math.abs(dy))return dx<0?'left':'right';
  return dy<0?'above':'below';
}

function contains(rect,x,y,pad=0){
  return x>=rect.left-pad&&x<=rect.right+pad&&y>=rect.top-pad&&y<=rect.bottom+pad;
}

export function createBlockDrag(overlay,prepare,suppressClick){
  let drag;
  function cancel(){
    if(!drag)return;
    const {hit,pointer,box,hint,hover,groups}=drag;
    drag=null;
    box.remove();
    hint.remove();
    for(const group of groups)group.remove();
    hover?.classList.remove('block-drop-target');
    hit.classList.remove('block-drag-source');
    if(hit.hasPointerCapture(pointer))hit.releasePointerCapture(pointer);
    window.removeEventListener('keydown',escape,true);
    window.removeEventListener('blur',cancel);
    window.removeEventListener('resize',cancel);
    window.removeEventListener('wheel',cancel,true);
  }
  function escape(event){
    if(event.key!=='Escape')return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }
  function start(event,hit,item,diagram){
    if(drag||event.button!==0||!event.isPrimary)return;
    event.stopPropagation();
    hit.setPointerCapture(event.pointerId);
    const siblings=new Set(diagram.nodes.filter(node=>node!==item&&node.parent===item.parent).map(node=>node.id));
    const targets=[...overlay.children].filter(el=>siblings.has(el.dataset.id));
    const groups=[];
    for(const group of diagram.groups){
      if(group.parent!==item.parent)continue;
      const outline=document.createElementNS(overlay.namespaceURI,'rect');
      for(const [key,value] of Object.entries(group.attributes))outline.setAttribute(key,value);
      outline.dataset.id=group.id;
      outline.setAttribute('aria-label',group.label||'分组');
      outline.setAttribute('pointer-events','none');
      outline.setAttribute('fill','none');
      overlay.append(outline);
      groups.push(outline);
      targets.push(outline);
    }
    const box=document.createElement('div'),hint=document.createElement('div');
    box.className='markdown-block-drop';
    box.textContent=item.label;
    hint.className='markdown-block-drag-hint';
    const viewport=overlay.closest('.markdown-diagram-viewport');
    drag={plans:new Map(),hit,item,pointer:event.pointerId,x:event.clientX,y:event.clientY,targets,viewport,box,hint,groups};
    window.addEventListener('keydown',escape,true);
    window.addEventListener('blur',cancel);
    window.addEventListener('resize',cancel);
    window.addEventListener('wheel',cancel,true);
  }
  function destination(x,y,releasing=false){
    const {bounds,targets,hover,side,box,commit}=drag;
    if(!bounds||!contains(bounds,x,y))return {};
    const inPreview=commit&&side!=='nest'&&contains(box.getBoundingClientRect(),x,y);
    if(contains(drag.source,x,y))return {};
    if(releasing&&inPreview)return {target:hover,side};
    let near,distance=Infinity;
    for(const [target,rect] of targets){
      if(contains(rect,x,y))return {target,side:dropSide((x-rect.left)/rect.width,(y-rect.top)/rect.height)};
      const dx=Math.max(rect.left-x,x-rect.right,0);
      const dy=Math.max(rect.top-y,y-rect.bottom,0);
      if(dx>drag.source.width+drag.gap||dy>drag.source.height+drag.gap||Math.min(dx,dy)>6)continue;
      if(dx+dy>=distance)continue;
      distance=dx+dy;
      const zone=dx>dy?(x<rect.left?'left':'right'):(y<rect.top?'above':'below');
      near={target,side:zone};
    }
    if(inPreview)return {target:hover,side};
    return near||{};
  }
  function move(event){
    if(event.pointerId!==drag?.pointer)return;
    const {clientX:x,clientY:y}=event;
    const {hit,item,viewport,box,hint}=drag;
    if(!hint.isConnected){
      if(Math.hypot(x-drag.x,y-drag.y)<4)return;
      drag.bounds=viewport.getBoundingClientRect();
      drag.targets=new Map(drag.targets.map(target=>[target,target.getBoundingClientRect()]));
      drag.gap=12*overlay.getScreenCTM().a;
      drag.source=hit.getBoundingClientRect();
      suppressClick();
      hit.classList.add('block-drag-source');
      viewport.append(hint);
      hint.textContent=item.label;
    }
    const {bounds}=drag;
    const localX=x-bounds.left,localY=y-bounds.top;
    const hintX=localX+234>bounds.width?'calc('+ (localX-14) +'px - 100%)':(localX+14)+'px';
    const hintY=localY+46>bounds.height?localY-46:localY+14;
    hint.style.transform='translate('+hintX+','+hintY+'px)';
    const {target,side}=destination(x,y);
    if(target===drag.hover&&side===drag.side)return;
    drag.hover?.classList.remove('block-drop-target');
    drag.hover=target;
    drag.side=side;
    drag.commit=null;
    box.remove();
    hint.textContent=item.label;
    if(!target)return;
    const action={type:side==='nest'?'nest':'sort',id:item.id,anchor:target.dataset.id,side};
    const key=side+':'+action.anchor;
    if(!drag.plans.has(key))drag.plans.set(key,prepare(action));
    const plan=drag.plans.get(key);
    if(!plan)return;
    drag.commit=plan.commit;
    const {gap}=drag;
    const rect=drag.targets.get(target);
    let left=rect.left,top=rect.top;
    if(side==='above')top-=plan.height+gap;
    if(side==='nest'){
      left+=(rect.width-plan.width)/2;
      top+=(rect.height-plan.height)/2;
    }
    if(side==='below')top=rect.bottom+gap;
    if(side==='left')left-=plan.width+gap;
    if(side==='right')left=rect.right+gap;
    Object.assign(box.style,{left:left-bounds.left+'px',top:top-bounds.top+'px',width:plan.width+'px',height:plan.height+'px'});
    box.dataset.side=side;
    hint.textContent=hints[side]+' · '+target.getAttribute('aria-label');
    target.classList.add('block-drop-target');
    viewport.append(box);
  }
  overlay.addEventListener('pointermove',move);
  overlay.addEventListener('pointerup',event=>{
    if(event.pointerId!==drag?.pointer)return;
    const {target,side}=destination(event.clientX,event.clientY,true);
    const commit=target===drag.hover&&side===drag.side?drag.commit:null;
    cancel();
    commit?.();
  });
  for(const type of ['lostpointercapture','pointercancel']){
    overlay.addEventListener(type,event=>{if(event.pointerId===drag?.pointer)cancel()});
  }
  return {start,cancel};
}
