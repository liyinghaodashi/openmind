export function createEventControls(container,commit){
  const overlay=document.createElementNS('http://www.w3.org/2000/svg','g');
  overlay.classList.add('markdown-swimlane-headers');
  const actions=document.createElement('div');
  actions.className='markdown-lane-actions';
  const add=document.createElement('button');
  add.type='button';
  add.textContent='新建卡片';
  add.setAttribute('aria-label','新建卡片');
  actions.append(add);
  const dialog=document.createElement('dialog');
  dialog.className='markdown-event-dialog';
  dialog.setAttribute('aria-label','事件建模卡片');
  dialog.innerHTML=`<form>
    <h2></h2>
    <label>类型<select name="kind"><option value="ui">界面</option><option value="processor">自动处理</option><option value="command">命令</option><option value="readmodel">读模型</option><option value="event">事件</option></select></label>
    <label>名称<input name="entity" required placeholder="例如 AddItem" autocomplete="off"></label>
    <label>数据（可选，每行一项）<textarea name="data" rows="5" placeholder="price: number" spellcheck="false"></textarea></label>
    <p role="alert"></p>
    <div class="dialog-actions"><button type="button" name="removeCard">删除卡片</button><button type="button" name="cancel">取消</button><button type="submit">保存</button></div>
  </form>`;
  container.append(dialog);
  const form=dialog.querySelector('form');
  const {kind,entity,data,removeCard,cancel}=form.elements;
  const error=dialog.querySelector('[role=alert]');
  let current,editing;
  function open(box){
    if(add.disabled||!current)return;
    editing=box;
    dialog.querySelector('h2').textContent=box?'编辑卡片 · '+box.id:'新建卡片';
    kind.value=box?.kind??'command';
    entity.value=box?.entity??'';
    data.value=box?.data??'';
    removeCard.hidden=!box;
    error.textContent='';
    dialog.showModal();
    entity.select();
    entity.focus();
  }
  function save(remove){
    try{
      commit(current,{id:editing?.id,remove,kind:kind.value,entity:entity.value.trim(),data:data.value});
      dialog.close();
    }catch(e){error.textContent=e.message}
  }
  add.onclick=()=>open();
  cancel.onclick=()=>dialog.close();
  removeCard.onclick=()=>save(true);
  form.onsubmit=event=>{event.preventDefault();save(false)};
  dialog.addEventListener('keydown',event=>{
    event.stopPropagation();
    if(event.target.tagName!=='BUTTON'||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    const buttons=[...form.querySelectorAll('button:not([hidden])')];
    buttons[(buttons.indexOf(event.target)+(event.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length].focus();
  });
  function show(preview){
    if(dialog.open)dialog.close();
    current=preview;
    overlay.replaceChildren();
    for(const {box,attributes} of preview?.cards??[]){
      const hit=document.createElementNS(overlay.namespaceURI,'rect');
      for(const [key,value] of Object.entries(attributes))hit.setAttribute(key,value);
      hit.dataset.kind='node';
      hit.dataset.id=box.id;
      hit.setAttribute('role','button');
      hit.setAttribute('aria-label','编辑 '+box.entity+' · '+box.id);
      hit.onclick=()=>open(box);
      hit.onkeydown=event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();open(box)}
      };
      overlay.append(hit);
    }
  }
  function setReadOnly(value){
    if(value&&dialog.open)dialog.close();
    add.disabled=value;
    overlay.style.display=value?'none':'';
    for(const hit of overlay.children)hit.setAttribute('tabindex',value?'-1':'0');
  }
  return {actions,overlay,show,setReadOnly};
}
