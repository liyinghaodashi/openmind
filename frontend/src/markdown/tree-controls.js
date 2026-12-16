export function createTreeControls(panel,commit){
  const overlay=document.createElementNS('http://www.w3.org/2000/svg','g');
  overlay.classList.add('markdown-swimlane-headers');
  const form=document.createElement('form');
  form.className='markdown-tree-editor';
  form.setAttribute('aria-label','目录树');
  form.innerHTML=`
    <header><h2>目录树</h2><button type="button" name="add">新增节点</button></header>
    <select name="entry" aria-label="当前节点"></select>
    <label>上级目录<select name="folder"></select></label>
    <label>类型<select name="kind"><option value="directory">目录</option><option value="file">文件</option></select></label>
    <label>名称<input name="labelText" required autocomplete="off"></label>
    <label>说明<input name="description" placeholder="可选"></label>
    <label>图标<input name="icon" placeholder="如 file、logos:react" spellcheck="false"></label>
    <label>样式类<input name="cssClass" placeholder="highlight 表示高亮" list="tree-classes" spellcheck="false"></label>
    <datalist id="tree-classes"><option value="highlight">高亮</option></datalist>
    <p role="alert"></p>
    <footer><button type="button" name="removeEntry">删除</button><button type="button" name="cancel">取消</button><button type="submit">保存</button></footer>`;
  const {entry,folder,kind,labelText,description,icon,cssClass,removeEntry,cancel,add}=form.elements;
  const error=form.querySelector('[role=alert]');
  let current,editing,previous,selected,initial,confirming=false,readOnly=false;
  function values(){
    return {name:labelText.value.trim(),nodeType:kind.value,description:description.value.trim(),
      icon:icon.value.trim(),cssClass:cssClass.value.trim(),parentIndex:folder.value===''?undefined:Number(folder.value)};
  }
  function canLeave(){
    if(!current||readOnly||selected!==undefined||initial===JSON.stringify(values()))return true;
    error.textContent='请先保存或取消当前修改。';
    return false;
  }
  function resetDelete(){
    confirming=false;
    removeEntry.textContent='删除';
    error.textContent='';
  }
  function open(row){
    if(row)previous=row;
    editing=row;
    const node=row?.node;
    entry.value=row?.index??'';
    entry.hidden=!current.tree.rows.length;
    folder.parentElement.hidden=!!row;
    folder.value=(row?row.parent:previous?.node.nodeType==='directory'?previous:previous?.parent)?.index??'';
    kind.value=node?.nodeType??(current.tree.rows.length?'file':'directory');
    kind.querySelector('[value=file]').disabled=!!node?.children.length&&node.nodeType==='directory';
    labelText.value=node?.name??'';
    description.value=node?.description??'';
    icon.value=node?.icon??'';
    cssClass.value=node?.cssClass??'';
    removeEntry.hidden=add.hidden=!row;
    cancel.hidden=!current.tree.rows.length;
    resetDelete();
    initial=JSON.stringify(values());
    for(const hit of overlay.children)hit.setAttribute('aria-pressed',String(hit.dataset.id===String(row?.index)));
  }
  function choose(row){
    if(canLeave())open(row);
    else entry.value=editing?.index??'';
  }
  function save(remove){
    if(readOnly||selected!==undefined)return;
    try{
      selected=commit(current,{...values(),index:editing?.index,remove});
      if(selected===undefined)open(editing);
    }catch(e){error.textContent=e.message}
  }
  entry.onchange=()=>choose(current.tree.rows[entry.value]);
  add.onclick=()=>{choose();if(!editing)labelText.focus()};
  cancel.onclick=()=>open(previous);
  form.oninput=resetDelete;
  removeEntry.onclick=()=>{
    if(!confirming&&editing.node.children.length){
      confirming=true;
      error.textContent='将同时删除 '+(editing.end-editing.index-1)+' 个子项。';
      removeEntry.textContent='确认删除';
    }else save(true);
  };
  form.onsubmit=event=>{event.preventDefault();save(false)};
  form.onkeydown=event=>{
    if(event.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'&&(confirming||!editing||initial!==JSON.stringify(values()))){
      event.preventDefault();event.stopPropagation();open(previous);
    }else if(event.target.closest('footer button')&&['ArrowLeft','ArrowRight'].includes(event.key)){
      event.preventDefault();event.stopPropagation();
      const buttons=[...form.querySelectorAll('footer button:not([hidden]):enabled')];
      buttons[(buttons.indexOf(event.target)+(event.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length].focus();
    }
  };
  function show(preview){
    const index=selected??editing?.index;
    selected=editing=previous=current=undefined;
    overlay.replaceChildren();
    form.remove();
    if(!preview?.tree)return;
    const {rows,boxes}=preview.tree;
    if(!rows){
      const status=document.createElement('p');
      status.setAttribute('role','status');
      status.textContent='请切换到原文编辑。侧栏支持按缩进编写的目录树。';
      panel.replaceChildren(status);
      return;
    }
    current=preview;
    panel.replaceChildren(form);
    entry.replaceChildren(new Option('新增节点',''));
    entry.firstChild.hidden=true;
    folder.replaceChildren(new Option('顶层',''));
    for(const row of rows){
      const {node,index,parent}=row;
      row.path=(parent?.path??'')+node.name+(node.nodeType==='directory'?'/':'');
      entry.add(new Option(row.path,index));
      if(node.nodeType==='directory')folder.add(new Option(row.path,index));
      const hit=document.createElementNS(overlay.namespaceURI,'rect');
      for(const [key,value] of Object.entries(boxes[index]))hit.setAttribute(key,value);
      hit.dataset.kind='tree';
      hit.dataset.id=index;
      hit.setAttribute('role','button');
      hit.setAttribute('tabindex','0');
      hit.setAttribute('aria-label','编辑 '+row.path);
      hit.onclick=()=>choose(row);
      hit.onkeydown=event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();choose(row)}
      };
      overlay.append(hit);
    }
    open(rows[index]??rows[0]);
  }
  function setReadOnly(value){
    readOnly=value;
    for(const control of form.elements)control.disabled=value&&control!==entry;
  }
  return {overlay,show,setReadOnly,canLeave};
}
