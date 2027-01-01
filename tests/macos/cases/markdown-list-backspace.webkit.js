try {
  const native=(inputAction,text='')=>new Promise(resolve=>{
    window.nativeInputDone=resolve;
    window.webkit.messageHandlers.result.postMessage({inputAction,text});
  });
  const doc={session:'list-backspace',path:'退格.md'};
  applySnapshot({...doc,version:1,source:'',root:{id:'r',label:'',children:[]}},{resetView:true});
  const root=markdown.editable,selection=window.getSelection(),writes=[];
  markdown.onBeforeInput=()=>true;
  markdown.onInput=value=>writes.push(value);
  markdown.setReadOnly(false);
  const check=(ok,label)=>{if(!ok)throw Error(label+JSON.stringify([root.innerHTML,markdown.currentSource(),selection.anchorNode?.nodeName,selection.anchorOffset]))};
  for(const marker of ['*','1.'])for(const exit of [true,false]){
    markdown.load(marker+' dist.tgz\n\n## 后文\n',{...doc,reset:true});
    root.focus();
    const item=root.querySelector('li');
    selection.collapse(item,item.childNodes.length);
    await native('enter');
    check(root.querySelectorAll('li').length===2,'Enter');
    await native('backspace');
    const previous=root.querySelector('li');
    check(root.querySelectorAll('li').length===1&&previous.contains(selection.anchorNode)&&previous.querySelectorAll('p').length===2&&previous.textContent.includes('dist.tgz'),'first');
    if(exit){
      await native('backspace');
      check(root.querySelector(':scope > p')?.contains(selection.anchorNode),'second');
    }
    await native('commit','文字');
    check(root.querySelector('li').textContent.includes('文字')===!exit&&root.querySelector('h2').textContent.includes('后文'),'typing');
    check(writes.at(-1)===markdown.currentSource(),'save');
    markdown.load(writes.at(-1),{...doc,reset:true});
    check(root.querySelector('li').textContent.includes('文字')===!exit&&root.textContent.includes('文字'),'reload');
  }
  for(const marker of ['*','1.']){
    const second=marker==='*'?'*':'2.';
    markdown.load(marker+' 前项\n'+second+' 后项\n',{...doc,reset:true});
    root.focus();
    const first=root.querySelector('li');
    selection.collapse(first,first.childNodes.length);
    await native('enter');
    await native('backspace');
    check(root.querySelectorAll('li').length===2&&root.querySelector('li').contains(selection.anchorNode),'middle');
    await native('commit','字');
    await native('backspace');
    check(!root.textContent.includes('字')&&root.querySelector('li').contains(selection.anchorNode),'delete text');
    await native('backspace');
    check(root.querySelector(':scope > p')?.contains(selection.anchorNode),'exit middle');
    await native('commit','正文');
    check(root.querySelectorAll(':scope > ul,:scope > ol').length===2&&root.lastElementChild.textContent.includes('后项'),'keep following list');
  }
  markdown.load('* 父项\n  * 子项\n',{...doc,reset:true});
  root.focus();
  const child=root.querySelector('li li');
  selection.collapse(child,child.childNodes.length);
  await native('enter');
  await native('backspace');
  check(root.querySelector('li li').contains(selection.anchorNode),'nested continuation');
  await native('backspace');
  await native('commit','父级正文');
  check(root.querySelector('li').textContent.includes('父级正文')&&!root.querySelector('li li').textContent.includes('父级正文'),'nested exit');
  markdown.load('1. 第一项\n2. 第二项\n',{...doc,reset:true});
  root.focus();
  const last=root.querySelector('li:last-child');
  selection.collapse(last,last.childNodes.length);
  await native('enter');
  const before=markdown.currentSource();
  await native('backspace');
  await native('backspace');
  const undo=async()=>{
    root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));
    await new Promise(resolve=>setTimeout(resolve,100));
  };
  await undo();
  check(root.querySelectorAll('li').length===2&&root.querySelector('li:last-child').querySelectorAll('p').length===2&&root.querySelector('li:last-child').textContent.includes('第二项'),'undo second');
  await undo();
  check(markdown.currentSource()===before&&root.querySelectorAll('li').length===3,'undo first');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: list Backspace'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:String(error)})}
