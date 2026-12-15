export function createEventControls(panel,commit){
  const overlay=document.createElementNS('http://www.w3.org/2000/svg','g');
  overlay.classList.add('markdown-swimlane-headers');
  const form=document.createElement('form');
  form.className='markdown-event-editor';
  form.setAttribute('aria-label','事件建模卡片');
  form.innerHTML=`
    <header><h2>事件建模</h2><button type="button" name="add">新建卡片</button></header>
    <select name="frame" aria-label="当前卡片"></select>
    <label>类型<select name="kind"><option value="ui">界面</option><option value="processor">自动处理</option><option value="command">命令</option><option value="readmodel">读模型</option><option value="event">事件</option></select></label>
    <label>名称<input name="entity" required placeholder="输入名称" autocomplete="off"></label>
    <label>数据<textarea name="data" rows="6" placeholder="每行一项" spellcheck="false"></textarea></label>
    <p role="alert"></p>
    <footer><button type="button" name="removeCard">删除卡片</button><button type="button" name="cancel">取消</button><button type="submit">保存</button></footer>`;
  const {frame,kind,entity,data,removeCard,cancel,add}=form.elements;
  const error=form.querySelector('[role=alert]');
  let current,editing,previous,selectAdded=false;
  function dirty(){
    return entity.value!==(editing?.entity??'')||kind.value!==(editing?.kind??'command')||data.value!==(editing?.data??'');
  }
  function open(box){
    if(box)previous=box;
    editing=box;
    frame.value=box?.id??'';
    kind.value=box?.kind??'command';
    entity.value=box?.entity??'';
    data.value=box?.data??'';
    removeCard.hidden=!box;
    add.hidden=!box;
    cancel.hidden=!current.cards.length;
    error.textContent='';
    for(const hit of overlay.children)hit.setAttribute('aria-pressed',String(hit.dataset.id===box?.id));
  }
  function choose(box){
    if(dirty()){
      frame.value=editing?.id??'';
      error.textContent='请先保存或取消当前修改。';
      return;
    }
    open(box);
  }
  function save(remove){
    try{
      selectAdded=!editing;
      commit(current,{id:editing?.id,remove,kind:kind.value,entity:entity.value.trim(),data:data.value});
      error.textContent='';
    }catch(e){selectAdded=false;error.textContent=e.message}
  }
  add.onclick=()=>{choose();if(!editing)entity.focus()};
  frame.onchange=()=>choose(current.cards.find(card=>card.box.id===frame.value)?.box);
  cancel.onclick=()=>open(previous);
  removeCard.onclick=()=>save(true);
  form.onsubmit=event=>{event.preventDefault();save(false)};
  form.addEventListener('keydown',event=>{
    if(event.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();cancel.click();
      return;
    }
    if(!event.target.closest('footer button')||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const buttons=[...form.querySelectorAll('footer button:not([hidden])')];
    buttons[(buttons.indexOf(event.target)+(event.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length].focus();
  });
  function show(preview){
    current=preview;
    overlay.replaceChildren();
    if(!preview?.cards){
      form.remove();
      editing=previous=undefined;
      selectAdded=false;
      return;
    }
    previous=undefined;
    panel.replaceChildren(form);
    frame.hidden=!preview.cards.length;
    frame.replaceChildren();
    const draft=new Option('新建卡片','');
    draft.hidden=true;
    frame.add(draft);
    for(const {box,attributes} of preview.cards){
      const label=box.entity||'未命名事件';
      frame.add(new Option(box.id+' · '+label,box.id));
      const hit=document.createElementNS(overlay.namespaceURI,'rect');
      for(const [key,value] of Object.entries(attributes))hit.setAttribute(key,value);
      hit.dataset.kind='node';
      hit.dataset.id=box.id;
      hit.setAttribute('role','button');
      hit.setAttribute('aria-label','编辑 '+label+' · '+box.id);
      hit.onclick=()=>choose(box);
      hit.onkeydown=event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();choose(box)}
      };
      overlay.append(hit);
    }
    const selected=selectAdded?preview.cards.at(-1):preview.cards.find(card=>card.box.id===editing?.id);
    selectAdded=false;
    open((selected??preview.cards[0])?.box);
  }
  function setReadOnly(value){
    for(const control of form.elements)control.disabled=value&&control!==frame;
    overlay.style.display=value?'none':'';
    for(const hit of overlay.children)hit.setAttribute('tabindex',value?'-1':'0');
  }
  return {overlay,show,setReadOnly};
}
