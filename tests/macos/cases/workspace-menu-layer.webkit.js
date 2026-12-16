try{
  const assert=(ok,message)=>{if(!ok)throw Error(message)};
  const path='源/笔记.md';
  window.__fileDragFixture.documents.get(path).source='~~~mermaid\nblock\n  columns 1\n  L3 L2 L1\n~~~\n';
  await openDocument(path);
  const expand=()=>markdown.editable.querySelector('[data-mermaid-preview="ready"] [data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<100&&!expand();i++)await new Promise(requestAnimationFrame);
  expand().click();
  setSidebarWidth(244);
  native.RecentWorkspaces=async()=>[{id:'notes',name:'笔记',root:'/notes'}];
  let opened;
  native.OpenRecentWorkspaceInFinder=async id=>{opened=id};
  await toggleWorkspaceMenu();
  const finder=document.querySelector('.recent-workspace-finder');
  const box=finder.getBoundingClientRect();
  const x=box.left+box.width/2,y=box.top+box.height/2;
  const viewer=document.querySelector('.markdown-code-viewer');
  assert(!viewer.hidden&&x>viewer.getBoundingClientRect().left,'未覆盖工作台');
  const target=document.elementFromPoint(x,y);
  assert(finder.contains(target),'工作台遮挡了常用文件夹右侧按钮');
  target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  assert(opened==='notes','未触发访达操作');
  finder.dispatchEvent(new MouseEvent('contextmenu',{clientX:x-30,clientY:y-20,bubbles:true,cancelable:true}));
  assert($('remove-recent-workspace').contains(document.elementFromPoint(x,y)),'右键菜单应在文件夹列表上方');
  $('remove-recent-workspace').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  finder.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert($('workspace-menu').hidden&&viewer.contains(document.elementFromPoint(x,y)),'关闭后应恢复工作台交互');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 常用文件夹菜单覆盖 Mermaid 工作台'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
