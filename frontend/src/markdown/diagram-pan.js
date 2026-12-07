export function bindDiagramPan(viewer, viewport, layer, zoomOut, zoomIn, resetButton) {
  const scales=[0.25,0.5,0.75,1,1.25,1.5,2,3,4,6,8,12,16];
  const min=scales[0], max=scales.at(-1);
  let scale=1, x=0, y=0, drag, moved=false;

  function apply(){
    layer.style.setProperty('--diagram-x',x+'px');
    layer.style.setProperty('--diagram-y',y+'px');
    zoomOut.disabled=scale===min;
    zoomIn.disabled=scale===max;
  }
  function zoom(next,anchorX=0,anchorY=0){
    stop();
    const ratio=next/scale;
    x=anchorX+(x-anchorX)*ratio;
    y=anchorY+(y-anchorY)*ratio;
    scale=next;
    layer.style.setProperty('--diagram-scale',scale);
    apply();
  }
  function step(increase){
    zoom(increase?(scales.find(value=>value>scale)??max):(scales.findLast(value=>value<scale)??min));
  }
  zoomOut.addEventListener('click',()=>step(false));
  zoomIn.addEventListener('click',()=>step(true));
  viewer.addEventListener('keydown',event=>{
    if(viewport.hidden||event.defaultPrevented||event.isComposing||!event.metaKey||event.ctrlKey||event.altKey)return;
    if(!['+','=','-'].includes(event.key))return;
    event.preventDefault();
    event.stopPropagation();
    step(event.key!=='-');
  });
  viewport.addEventListener('wheel',event=>{
    if(!event.metaKey||event.ctrlKey||event.altKey||!event.deltaY)return;
    event.preventDefault();
    const rect=viewport.getBoundingClientRect();
    const unit=event.deltaMode===1?16:event.deltaMode===2?rect.height:1;
    const next=Math.min(max,Math.max(min,scale*Math.exp(-event.deltaY*unit*0.004)));
    zoom(next,event.clientX-rect.left-rect.width/2,event.clientY-rect.top-rect.height/2);
  },{passive:false});
  resetButton.addEventListener('click',reset);

  function stop() {
    if(!drag)return;
    const {target,id}=drag;
    drag=null;
    if(target.hasPointerCapture(id))target.releasePointerCapture(id);
    viewport.classList.remove('panning');
  }

  viewport.addEventListener('pointerdown',()=>{if(!drag)moved=false},true);
  viewport.addEventListener('pointerdown',event=>{
    if(drag||event.button!==0||!event.isPrimary)return;
    drag={id:event.pointerId,target:event.target,startX:event.clientX,startY:event.clientY,x,y};
    event.target.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove',event=>{
    if(event.pointerId!==drag?.id)return;
    const dx=event.clientX-drag.startX, dy=event.clientY-drag.startY;
    if(!moved&&Math.hypot(dx,dy)<4)return;
    moved=true;
    viewport.classList.add('panning');
    x=drag.x+dx;
    y=drag.y+dy;
    apply();
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    viewport.addEventListener(type,event=>{if(event.pointerId===drag?.id)stop()});
  }
  viewport.addEventListener('click',event=>{
    if(moved&&event.detail){event.stopPropagation();event.preventDefault()}
  },true);
  window.addEventListener('blur',stop);
  function reset(){
    moved=false;
    x=y=0;
    zoom(1);
  }
  return reset;
}
