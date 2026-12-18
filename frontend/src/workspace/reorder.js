export function bindWorkspaceReorder(list,save){
  return bindListReorder(list,save,{
    rowFor:target=>target.closest('.recent-workspace-finder')?null:target.closest('.recent-workspace-row'),
    keyFor:row=>row.dataset.workspaceKey,
    holdMs:300
  });
}

export function bindListReorder(list,save,{rowFor,keyFor,holdMs=0}){
  let press=null,blockClick=false,saving=false;
  function cancel(){
    if(!press)return;
    clearTimeout(press.timer);
    cancelAnimationFrame(press.frame);
    const {rows,id}=press;
    press=null;
    if(list.hasPointerCapture(id))list.releasePointerCapture(id);
    list.classList.remove('reordering');
    for(const row of rows){
      row.classList.remove('dragging');
      row.style.transform='';
    }
  }
  list.addEventListener('click',event=>{
    if(!blockClick||!event.detail)return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);
  list.addEventListener('pointerdown',event=>{
    if(press)return;
    blockClick=false;
    const row=rowFor(event.target);
    if(!row||saving||event.button!==0||event.ctrlKey||list.children.length<2)return;
    const rows=[...list.children],from=rows.indexOf(row);
    const {pointerId:id,clientX:x,clientY:y}=event;
    press={rows,id,x,y,from,to:from,scroll:list.scrollTop};
    if(holdMs)press.timer=setTimeout(start,holdMs);
  });
  function start(){
    const {rows,from,id}=press;
    const row=rows[from];
    list.setPointerCapture(id);
    press.height=row.getBoundingClientRect().height;
    blockClick=true;
    list.classList.add('reordering');
    row.classList.add('dragging');
  }
  function preview(y){
    const {rows,height,from}=press;
    const delta=y-press.y+list.scrollTop-press.scroll;
    const to=Math.max(0,Math.min(rows.length-1,from+Math.round(delta/height)));
    press.to=to;
    rows.forEach((row,i)=>{
      const shift=i===from?Math.max(-from*height,Math.min((rows.length-1-from)*height,delta)):
        i>from&&i<=to?-height:i<from&&i>=to?height:0;
      row.style.transform='translateY('+shift+'px)';
    });
  }
  function scrollAtEdge(){
    const {top,bottom}=list.getBoundingClientRect();
    const y=press.pointerY,before=list.scrollTop;
    list.scrollTop+=y<top+16?-5:y>bottom-16?5:0;
    preview(y);
    if(list.scrollTop!==before)press.frame=requestAnimationFrame(scrollAtEdge);
  }
  window.addEventListener('pointermove',event=>{
    if(press?.id!==event.pointerId)return;
    if(!press.height){
      if(holdMs){
        if(Math.hypot(event.clientX-press.x,event.clientY-press.y)>6)cancel();
        return;
      }
      if(Math.abs(event.clientY-press.y)<5)return;
      start();
    }
    press.pointerY=event.clientY;
    cancelAnimationFrame(press.frame);
    scrollAtEdge();
  });
  window.addEventListener('pointerup',async event=>{
    if(press?.id!==event.pointerId)return;
    if(press.height)preview(event.clientY);
    const {rows,from,to}=press;
    cancel();
    if(from===to)return;
    rows.splice(to,0,...rows.splice(from,1));
    saving=true;
    try{await save(rows.map(keyFor))}
    finally{saving=false}
  });
  window.addEventListener('pointercancel',cancel);
  window.addEventListener('blur',cancel);
  list.addEventListener('lostpointercapture',event=>{if(event.target===list)cancel()});
  window.addEventListener('keydown',event=>{
    if(press&&event.key==='Escape'){
      event.preventDefault();event.stopPropagation();cancel();
    }
  },true);
  return cancel;
}
