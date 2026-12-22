try{
  const session='heading-ime',path='标题.md';
  applySnapshot({session,path,source:'\n',version:1,root:{id:'r',children:[]}},{resetView:true});
  markdown.onBeforeInput=()=>true;
  markdown.onInput=()=>{};
  markdown.setReadOnly(false);
  const body=markdown.editable;
  for(let level=1;level<=6;level++){
    const source='正文\n\n'+'#'.repeat(level)+' 数据采集整体流程\n';
    markdown.load(source,{session,path,reset:true});
    body.focus();
    await new Promise(resolve=>setTimeout(resolve,150));
    const heading=body.querySelector('h'+level),box=heading.getBoundingClientRect();
    await new Promise(resolve=>{
      window.__nodePointerDone=resolve;
      window.webkit.messageHandlers.pointer.postMessage({x:box.left+2,y:box.top+box.height/2,count:1});
    });
    let marked;
    body.addEventListener('input',event=>{
      if(!event.isComposing)return;
      const range=getSelection().getRangeAt(0);
      marked=range.getBoundingClientRect();
    },{once:true});
    await new Promise(resolve=>{
      window.__composeDone=resolve;
      window.webkit.messageHandlers.compose.postMessage({});
    });
    if(!marked||marked.height<box.height/3||marked.left<box.left-1||marked.right>box.right||marked.top<box.top-2||marked.top>box.bottom)
      throw Error(JSON.stringify({marked,box,html:heading.innerHTML}));
    if(markdown.editor.getValue()!==source.replace('数据','密码数据'))throw Error(markdown.editor.getValue());
  }
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: heading IME'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message})}
