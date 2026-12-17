try {
  const settle=()=>new Promise(resolve=>setTimeout(resolve,100));
  const source='原文\n',session='tab',path='空格.md';
  applySnapshot({session,path,version:1,source,root:{id:'r',label:'',children:[]}},{resetView:true});
  markdown.onInput=()=>{};markdown.onBeforeInput=()=>true;
  const body=markdown.editable;
  const check=async(initial,offset,expected)=>{
    markdown.load(initial,{session,path,reset:true});markdown.setReadOnly(false);
    body.focus();
    await settle();
    const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
    let node=walker.nextNode();
    while(node&&!node.data.includes('原文'))node=walker.nextNode();
    getSelection().collapse(node||body,(node?.data.indexOf('原文')??0)+offset);
    const tab=new KeyboardEvent('keydown',{key:'Tab',code:'Tab',bubbles:true,cancelable:true});
    body.dispatchEvent(tab);
    await settle();
    if(!body.textContent.includes('    '))throw new Error(body.innerHTML);
    if(initial===source&&offset===1){
      if(markdown.currentSource()!=='原    文\n')throw new Error('Tab did not save four spaces');
      body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));
      await settle();
      if(markdown.currentSource()!==source)throw new Error('Tab undo failed');
      body.dispatchEvent(new KeyboardEvent('keydown',{key:'y',metaKey:true,bubbles:true,cancelable:true}));
      await settle();
    }
    document.execCommand('insertText',false,'字');
    await settle();
    if(!tab.defaultPrevented||markdown.currentSource()!==expected)throw new Error(JSON.stringify([expected,markdown.currentSource(),body.innerHTML]));
    markdown.load(expected,{session,path,reset:true});
    if(markdown.editor.getValue()!==expected)throw new Error('Reload '+JSON.stringify(markdown.editor.getValue()));
  };
  await check('',0,'    字\n');
  await check(source,1,'原    字文\n');
  await check(source,0,'    字原文\n');
  await check('上行\n原文\n',0,'上行\n    字原文\n');
  await check(source,2,'原文    字\n');
  await check('```js\n原文\n```\n',0,'```js\n    字原文\n```\n');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Tab inserts four spaces and keeps the caret after them'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message+'\n'+error.stack})}
