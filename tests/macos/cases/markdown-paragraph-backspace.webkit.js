try{
  const native=(inputAction,text='')=>new Promise(resolve=>{
    window.nativeInputDone=resolve;
    window.webkit.messageHandlers.result.postMessage({inputAction,text});
  });
  const session='backspace',path='退格.md',source='上文\n\n\n\n\n如\n';
  applySnapshot({session,path,source,version:1,root:{id:'r',children:[]}},{resetView:true});
  const writes=[],body=markdown.editable,selection=getSelection();
  markdown.onInput=value=>writes.push(value);markdown.onBeforeInput=()=>true;
  markdown.setReadOnly(false);
  body.focus();
  const position=(move=false)=>{
    const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
    let node;
    while(node=walker.nextNode())if(node.data.includes('如')){
      const index=node.data.lastIndexOf('如');
      if(move)selection.collapse(node,index);
      const range=document.createRange();
      range.setStart(node,index);range.setEnd(node,index+1);
      return range.getBoundingClientRect().top;
    }
    throw Error(body.innerHTML);
  };
  for(const mode of ['reload','typing','gap']){
    markdown.load(mode==='reload'?source:mode==='gap'?'上文\n\n如\n':'上文\n',{session,path,reset:true});
    body.focus();
    if(mode==='typing'){
      selection.collapse(body.firstChild,body.firstChild.childNodes.length);
      for(let i=0;i<5;i++)await native('enter');
      await native('commit','如');
    }
    position(true);
    writes.length=0;
    const initial=mode==='gap'?2:5;
    for(let count=initial-1;count>=0;count--){
      const before=body.innerHTML,top=position();
      await native('backspace');
      const expected='上文'+'\n'.repeat(count)+'如\n';
      if(position()>=top||writes.at(-1)!==expected||writes.length!==initial-count)throw Error(JSON.stringify({mode,count,before,after:body.innerHTML,writes}));
    }
  }
  markdown.load(source,{session,path,reset:true});
  body.focus();position(true);
  await native('backspace');
  const history=async(action,expected)=>{
    body.dispatchEvent(new KeyboardEvent('keydown',{key:action==='undo'?'z':'y',metaKey:true,bubbles:true,cancelable:true}));
    await new Promise(resolve=>setTimeout(resolve,120));
    if(markdown.currentSource()!==expected)throw Error(action+': '+JSON.stringify([markdown.currentSource(),body.innerHTML,writes.slice(-4)]));
  };
  await history('undo',source);
  await history('redo',source.replace('\n',''));
  markdown.load('上文如\n',{session,path,reset:true});
  body.focus();position(true);
  await native('enter');
  await native('backspace');
  if(markdown.currentSource()!=='上文如\n')throw Error('Enter and Backspace: '+body.innerHTML);
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: paragraph Backspace'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
