try{
  const native=(inputAction,text='')=>new Promise(resolve=>{
    window.nativeInputDone=resolve;
    window.webkit.messageHandlers.result.postMessage({inputAction,text});
  });
  const settle=()=>new Promise(resolve=>setTimeout(resolve,120));
  const session='spacing',path='输入.md',prefix='首段\n\n问题\n回答',source=prefix+'\n\n如\n';
  applySnapshot({session,path,source,version:1,root:{id:'r',children:[]}},{resetView:true});
  const body=markdown.editable,selection=getSelection(),writes=[],caret=document.querySelector('.global-caret');
  markdown.onInput=value=>writes.push(value);markdown.onBeforeInput=()=>true;markdown.setReadOnly(false);
  const lastRect=()=>{
    const range=document.createRange();
    range.selectNodeContents(body.lastElementChild);
    return [...range.getClientRects()].filter(r=>r.width>0).at(-1);
  };
  for(const [mode,count] of [['start',2],['end',3],['paste',2],['start',1]]){
    markdown.load(source,{session,path,reset:true});body.focus();await settle();
    const last=body.lastElementChild;
    if(mode==='end'){
      const prev=last.previousElementSibling.previousElementSibling;
      selection.collapse(prev,prev.childNodes.length);
    }else selection.collapse(last.lastChild,0);
    if(mode==='paste'){
      const data=new DataTransfer();data.setData('text/plain','\n'.repeat(count));
      body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    }else for(let i=0;i<count;i++)await native('enter');
    const expected=prefix+'\n'.repeat(count+2)+'如\n';
    if(markdown.currentSource()!==expected)throw Error(mode+' lost a newline before input');
    const {right,top,height}=lastRect();
    const hit=document.caretRangeFromPoint(right+3,top+height/2);
    selection.collapse(hit.startContainer,hit.startOffset);await settle();
    writes.length=0;
    const check=step=>{
      const box=caret.getBoundingClientRect(),text=lastRect();
      if(caret.hidden||Math.abs(text.top-top)>1||Math.abs(box.top-text.top)>2||Math.abs(box.left-text.right)>2)
        throw Error(JSON.stringify({mode,step,top,box,text}));
    };
    check('click');
    for(const marked of ['h','he']){
      await native('mark',marked);await settle();check(marked);
      if(writes.length)throw Error('Saved composition');
    }
    await native('commit','何');await settle();check('commit');
    const committed=expected.slice(0,-1)+'何\n';
    if(writes.length!==1||writes[0]!==committed)throw Error(mode+' commit changed spacing or saved twice');
    for(const [key,value] of [['z',expected],['y',committed]]){
      body.dispatchEvent(new KeyboardEvent('keydown',{key,metaKey:true,bubbles:true,cancelable:true}));
      await settle();
      if(markdown.currentSource()!==value)throw Error(mode+' history '+key+' failed');
    }
    markdown.load(committed,{session,path,reset:true});await settle();
    if(Math.abs(lastRect().top-top)>1||markdown.editor.getValue()!==committed)throw Error(mode+' reload moved text');
  }
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: paragraph spacing through Enter, paste, IME, save and reload'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
