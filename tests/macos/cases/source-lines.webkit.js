try {
  const assert=(ok,message)=>{if(!ok)throw Error(message)};
  const editor=$('source-editor'),lines=$('source-lines'),toggle=$('setting-sourceLineNumbers');
  const settle=()=>new Promise(resolve=>setTimeout(resolve,100));
  Object.assign(window.__mindRules.settings,{mindExportPng:true,mdImageStorage:"base64"});await settings.reload();
  assert(toggle.checked,'Missing preference should enable line numbers'+document.querySelector(".settings-status").textContent);
  for(const path of ['行号.mind.md','行号.md']){
    const source=('中文 abc\t'.repeat(80)+'\n\n').repeat(64);
    applySnapshot({session:path,version:1,path,source,root:{id:'r',label:'行号',children:[]}},{resetView:true});
    await toggleSource(true);
    await settle();
    assert(!lines.hidden&&editor.value===source,path+' source '+[lines.hidden,editor.value.length,source.length,state.sourceOpen,state.blocked]);
    if(path.endsWith('.mind.md')){
      assert(lines.textContent.split('\n').at(-1)==='129','Number trailing empty line');
      editor.scrollLeft=100;
      assert(editor.scrollLeft>0&&lines.scrollLeft===0,'Gutter stays fixed');
    }else{
      assert(lines.childElementCount===129,'Soft wraps must not add numbers');
      assert(lines.firstChild.offsetHeight>lines.children[1].offsetHeight,'Mirror long lines');
    }
    assert(Math.abs(lines.scrollHeight-editor.scrollHeight)<=1,path+' heights '+lines.scrollHeight+' / '+editor.scrollHeight);
    editor.scrollTop=editor.scrollHeight;
    await settle();
    assert(Math.abs(lines.scrollTop-editor.scrollTop)<=1,path+' scroll '+[lines.scrollTop,editor.scrollTop,lines.clientHeight,editor.clientHeight]);
    toggle.click();await settings.flush();
    assert(lines.hidden&&window.__mindRules.settings.sourceLineNumbers===false,'Disable and save');
    toggle.click();await settings.flush();await settle();
    assert(!lines.hidden&&Math.abs(lines.scrollTop-editor.scrollTop)<=1,'Restore at current scroll position');
    await toggleSource(false);
  }
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: source line numbers'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message+'\n'+error.stack})}
