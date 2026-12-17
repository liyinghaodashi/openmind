try{
  const session='caret',path='退格.md',prefix='上文',source=prefix+'\n\n\n\n\n如\n';
  applySnapshot({session,path,source,version:1,root:{id:'r',children:[]}},{resetView:true});
  const body=markdown.editable,caret=document.querySelector('.global-caret');
  markdown.onInput=()=>{};markdown.onBeforeInput=()=>true;markdown.setReadOnly(false);
  const key=()=>new Promise(resolve=>{window.__mindKeyDone=resolve;window.webkit.messageHandlers.deleteKey.postMessage({})});
  const rect=()=>{
    const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
    let node;
    while(node=walker.nextNode())if(node.data.endsWith('如')){
      const range=document.createRange(),index=node.data.lastIndexOf('如');
      range.setStart(node,index);range.setEnd(node,index+1);
      return range.getBoundingClientRect();
    }
    throw Error(body.innerHTML);
  };
  const settle=()=>new Promise(resolve=>setTimeout(resolve,150));
  const checkCaret=step=>{
    const box=caret.getBoundingClientRect(),r=rect();
    if(caret.hidden||Math.abs(box.x-r.x)>1||Math.abs(box.y-r.y)>1)
      throw Error(step+' caret offset '+JSON.stringify([box.x-r.x,box.y-r.y]));
    return r.top;
  };
  for(const count of [5,2]){
    const content=n=>prefix+'\n'.repeat(n)+'如\n';
    markdown.load(content(count),{session,path,reset:true});
    body.focus();await settle();
    const {left,top,height}=rect();
    await new Promise(resolve=>{
      window.__nodePointerDone=resolve;
      window.webkit.messageHandlers.pointer.postMessage({x:left+2,y:top+height/2,count:1});
    });
    await settle();
    let previous=checkCaret('click');
    const lineHeight=parseFloat(getComputedStyle(body).lineHeight);
    for(let remaining=count-1;remaining>=1;remaining--){
      await key();
      const y=checkCaret('remaining '+remaining);
      if(markdown.currentSource()!==content(remaining))throw Error('Unexpected saved text at '+remaining);
      if(y>=previous||Math.abs(y-previous)>lineHeight+1||count===5&&Math.abs(previous-y-lineHeight)>1)throw Error('Unexpected movement '+(previous-y));
      previous=y;
    }
    document.execCommand('insertText',false,'字');await settle();
    if(markdown.currentSource()!==prefix+'\n字如\n')throw Error("Typing missed the insertion point");
  }
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Backspace caret'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
