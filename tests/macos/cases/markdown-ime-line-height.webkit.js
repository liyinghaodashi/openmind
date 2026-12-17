try{
  const native=(inputAction,text='')=>new Promise(resolve=>{
    window.nativeInputDone=resolve;
    window.webkit.messageHandlers.result.postMessage({inputAction,text});
  });
  const settle=()=>new Promise(resolve=>setTimeout(resolve,120));
  const session='ime-spacing',path='草稿.md',source='# 草稿\n\n上一段\n\n末段\n';
  applySnapshot({session,path,source,version:1,root:{id:'r',children:[]}},{resetView:true});
  const body=markdown.editable,caret=document.querySelector('.global-caret'),writes=[];
  markdown.onInput=value=>writes.push(value);markdown.onBeforeInput=()=>true;markdown.setReadOnly(false);
  body.focus();await settle();
  const last=body.lastElementChild;
  getSelection().collapse(last,last.childNodes.length);
  await native('enter');await native('enter');await settle();
  const top=caret.getBoundingClientRect().top,scroll=body.scrollTop;
  if(caret.hidden)throw Error('Missing caret after Enter');
  writes.length=0;
  const check=step=>{
    const box=caret.getBoundingClientRect();
    const range=document.createRange();
    range.selectNodeContents(body.lastElementChild);
    const text=[...range.getClientRects()].filter(r=>r.width>0).at(-1);
    if(body.scrollTop!==scroll||caret.hidden||Math.abs(box.top-top)>1||Math.abs(text.top-top)>1||Math.abs(box.left-text.right)>2)
      throw Error(JSON.stringify({step,top,caret:box.top,text:text.top,writes,html:body.innerHTML}));
  };
  for(const marked of ['s','ski','skill']){
    await native('mark',marked);await settle();check(marked);
    if(writes.length)throw Error('Saved composition');
  }
  await native('commit','skill');await settle();check('commit');
  const expected=source+'\nskill\n';
  if(writes.length!==1||writes[0]!==expected)throw Error(JSON.stringify(writes));
  body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));
  await settle();
  if(caret.hidden||Math.abs(caret.getBoundingClientRect().top-top)>1||body.textContent.includes('skill'))throw Error('Undo moved the insertion line');
  await native('mark','ski');await settle();check('retry');
  await native('commit','skill');await settle();check('second commit');
  if(markdown.currentSource()!==expected)throw Error('Retry changed the document');
  markdown.load(expected,{session,path,reset:true});await settle();
  const saved=document.createRange();saved.selectNodeContents(body.lastElementChild);
  if(Math.abs(saved.getBoundingClientRect().top-top)>1)throw Error('Reload moved the line');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: IME after double Enter'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
