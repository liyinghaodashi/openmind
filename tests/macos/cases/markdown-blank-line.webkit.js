try{
  for(const ending of ['\n','\r\n']){
    const text='末段'+ending.repeat(3);
    markdown.load(text,{session:'trailing',path:'文末空行.md',reset:true});
    if(!markdown.loaded||markdown.editable.textContent.trim()!=='末段'||markdown.currentSource()!==text)throw new Error('文末连续空行导致正文加载异常');
  }
  const source='RabbitMQ 确认接收成功\n\n程序突然宕机\n还没有来得及更新。\n';
  applySnapshot({session:'blank',version:1,path:'空行.md',source,root:{id:'r',children:[]}},{resetView:true});
  markdown.onInput=()=>{};markdown.onBeforeInput=()=>true;markdown.setReadOnly(false);
  const root=markdown.editable, selection=getSelection();
  root.focus();selection.setPosition(root.firstElementChild.firstChild,0);
  selection.modify('move','forward','line');
  if(!root.querySelector('[data-paragraph-gap]')?.contains(selection.focusNode))throw new Error('向下移动跳过了段间空行 '+root.innerHTML);
  const offset=source.indexOf('\n')+1;
  if(sourceSelection(markdown).focus!==offset)throw new Error('Blank line source offset');
  restoreBodySelection(markdown,source,offset,offset,'none');
  if(!root.querySelector('[data-paragraph-gap]').contains(selection.focusNode))throw new Error('Blank line restore');
  selection.modify('extend','forward','line');
  if(selection.isCollapsed)throw new Error('Cannot extend from blank line');
  selection.collapseToStart();
  if(markdown.editor.getValue()!==source)throw new Error('Moving changed the Markdown');
  document.execCommand('insertText',false,'补充');
  await new Promise(resolve=>setTimeout(resolve,120));
  if(markdown.editor.getValue()!==source.replace('\n\n','\n补充\n'))throw new Error('Typing on blank line: '+JSON.stringify(markdown.editor.getValue())+' '+root.innerHTML);
  markdown.editor.vditor.toolbar.elements.undo.firstElementChild.click();
  await new Promise(resolve=>setTimeout(resolve,120));
  if(markdown.editor.getValue()!==source)throw new Error('Undo: '+root.innerHTML);
  markdown.load(source,{session:'blank',path:'空行.md',reset:true});
  selection.setPosition(root.firstElementChild.firstChild,2);
  document.execCommand('insertText',false,'A');
  await new Promise(resolve=>setTimeout(resolve,120));
  if(markdown.editor.getValue()!==source.slice(0,2)+'A'+source.slice(2))throw new Error('Ordinary typing changed blank line: '+root.innerHTML);
  markdown.load(source,{session:'blank',path:'空行.md',reset:true});
  const gap=root.querySelector('[data-paragraph-gap]');
  const box=gap.getBoundingClientRect();
  const hit=document.caretRangeFromPoint(box.left+50,box.top+box.height/2);
  if(!gap.contains(hit?.startContainer))throw new Error('Cannot click blank line');
  selection.setPosition(gap,0);
  document.execCommand('delete');
  await new Promise(resolve=>setTimeout(resolve,120));
  if(markdown.editor.getValue()!==source.replace('\n\n','\n'))throw new Error('Backspace: '+root.innerHTML);
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: paragraph blank line'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
