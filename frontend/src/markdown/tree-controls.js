import {nodeColors} from '../mind/node-colors.js';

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
    <div class="node-color-row"><span>文字颜色</span><div class="node-color-options" role="group" aria-label="文字颜色"></div></div>
    <p role="alert"></p>
    <footer><button type="button" name="removeEntry">删除</button></footer>`;
  const {entry,folder,kind,labelText,description,removeEntry,add}=form.elements;
  const error=form.querySelector('[role=alert]');
  const pendingFolder=new Option();
  let current,editing,previous,afterIndex,composing=false,confirming=false,readOnly=false;
  const colors=form.querySelector('.node-color-options');
  for(const {name,hex} of nodeColors()){
    const button=document.createElement('button');
    button.type='button';
    button.value=hex;
    button.title=name+'色 · 再次点击清除';
    button.setAttribute('aria-label',name+'色');
    const dot=document.createElement('span');
    dot.style.backgroundColor=hex;
    button.append(dot);
    button.onclick=()=>{
      if(editing&&canLeave())save(false,editing.color===hex?'':hex);
    };
    colors.append(button);
  }
  colors.onkeydown=event=>{
    if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    const buttons=[...colors.children];
    const step=event.key==='ArrowLeft'?-1:1;
    buttons[(buttons.indexOf(event.target)+step+buttons.length)%buttons.length].focus();
  };
  function changed(){
    const node=editing?.node;
    return labelText.value.trim()!==(node?.name??'')||description.value.trim()!==(node?.description??'')||
      (!!node&&kind.value!==node.nodeType);
  }
  function canLeave(){
    if(!current||readOnly)return true;
    if(composing)return false;
    return !changed()||save();
  }
  function resetDelete(){
    confirming=false;
    removeEntry.textContent='删除';
    error.textContent='';
  }
  function open(row,keepInput=false){
    pendingFolder.remove();
    afterIndex=undefined;
    if(row)previous=row;
    editing=row;
    const node=row?.node;
    entry.value=row?.index??'';
    entry.hidden=!current.tree.rows.length;
    folder.parentElement.hidden=!!row;
    folder.value=(row?row.parent:previous?.node.nodeType==='directory'?previous:previous?.parent)?.index??'';
    kind.value=node?.nodeType??(current.tree.rows.length?'file':'directory');
    kind.querySelector('[value=file]').disabled=!!node?.children.length&&node.nodeType==='directory';
    if(!keepInput){
      labelText.value=node?.name??'';
      description.value=node?.description??'';
    }
    colors.parentElement.hidden=removeEntry.hidden=add.hidden=!row;
    for(const button of colors.children)button.setAttribute('aria-pressed',String(button.value===row?.color));
    resetDelete();
    for(const hit of overlay.children)hit.setAttribute('aria-pressed',String(hit.dataset.id===String(row?.index)));
  }
  function choose(row){
    if(!row||!canLeave()){entry.value=editing?.index??'';return}
    open(row);
    overlay.children[row.index]?.focus({preventScroll:true});
  }
  function startAdd(placement){
    if(!editing||readOnly||!canLeave())return;
    const row=editing;
    open();
    if(placement==='sibling'){
      folder.value=row.parent?.index??'';
      afterIndex=row.index;
    }else if(placement==='child'&&row.node.nodeType==='file'){
      pendingFolder.text=row.path+'/';
      pendingFolder.value=row.index;
      folder.add(pendingFolder);
      folder.value=row.index;
    }
    labelText.focus();
  }
  function handleShortcut(event){
    if(!editing||readOnly||!['Tab','Enter'].includes(event.key))return;
    if(overlay.contains(event.target)&&event.target!==overlay.children[editing.index])return;
    event.preventDefault();
    if(!event.repeat)startAdd(event.key==='Tab'?'child':'sibling');
  }
  function save(remove=false,color){
    if(readOnly||!current||composing)return false;
    try{
      const result=commit(current,{
        name:labelText.value.trim(),description:description.value.trim(),nodeType:kind.value,
        parentIndex:folder.value===''?undefined:Number(folder.value),index:editing?.index,remove,
        color,afterIndex,promoteParent:folder.selectedOptions[0]===pendingFolder
      });
      if(result)show(result.preview,result.selected,!remove);
      return true;
    }catch(e){
      error.textContent=e.message+' 按 Esc 恢复。';
      return false;
    }
  }
  entry.onchange=()=>choose(current.tree.rows[entry.value]);
  add.onclick=()=>startAdd();
  function autosave(){
    resetDelete();
    if(!editing&&!labelText.value.trim())return;
    if(changed())save();
  }
  form.addEventListener('compositionstart',()=>{composing=true});
  form.addEventListener('compositionend',()=>{composing=false;autosave()});
  form.oninput=event=>{
    if(!composing&&!event.isComposing&&(event.target===labelText||event.target===description))autosave();
  };
  kind.onchange=autosave;
  folder.onchange=()=>{afterIndex=undefined;autosave()};
  removeEntry.onclick=()=>{
    if(!confirming&&editing.node.children.length){
      confirming=true;
      error.textContent='将同时删除 '+(editing.end-editing.index-1)+' 个子项。';
      removeEntry.textContent='确认删除';
    }else save(true);
  };
  form.onsubmit=event=>{event.preventDefault();autosave()};
  form.onkeydown=event=>{
    if(event.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'&&(confirming||!editing||changed())){
      event.preventDefault();event.stopPropagation();
      if(!editing&&previous&&!changed())choose(previous);
      else open(previous);
    }
  };
  function show(preview,index=editing?.index,keepInput=false){
    editing=previous=current=undefined;
    composing=false;
    overlay.replaceChildren();
    if(!preview?.tree){form.remove();return}
    const {rows,boxes}=preview.tree;
    if(!rows){
      const status=document.createElement('p');
      status.setAttribute('role','status');
      status.textContent='请切换到原文编辑。侧栏支持按缩进编写的目录树。';
      panel.replaceChildren(status);
      return;
    }
    current=preview;
    if(form.parentElement!==panel)panel.replaceChildren(form);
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
        if(event.isComposing||event.keyCode===229||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
        if(event.key===' '||(event.key==='Enter'&&editing!==row)){
          event.preventDefault();
          if(!event.repeat)choose(row);
        }
      };
      overlay.append(hit);
    }
    open(rows[index]??rows[0],keepInput);
  }
  function setReadOnly(value){
    readOnly=value;
    for(const control of form.elements)control.disabled=value&&control!==entry;
  }
  return {overlay,show,setReadOnly,canLeave,handleShortcut,isShowing:preview=>current===preview};
}
