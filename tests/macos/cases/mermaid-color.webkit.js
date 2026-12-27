try{
  const path='源/笔记.md',documentFile=window.__fileDragFixture.documents.get(path);
  const equipment='graph LR\nQ[量热仪] -->|共享文件夹| B[原料文件采集计算机]\nF[工分仪] -->|共享文件夹| B\nA[ICP] -->|共享文件夹| B\nB --> Z[collect]\nO[ONH] --> Z';
  documentFile.source='正文\n\n```mermaid\n'+equipment+'\n```\n\n结尾\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);await settle();
  const open=async()=>{
    const expand=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
    for(let i=0;i<60&&!expand();i++)await settle();
    expand().click();
  };
  const viewer=document.querySelector('.markdown-code-viewer');
  await open();
  const original=documentFile.source;
  const inspectONH=()=>viewer.querySelector('[data-kind="node"][data-id="O"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  inspectONH();
  const colors=()=>viewer.querySelectorAll('.markdown-flow-color button');
  assert(colors().length===9&&colors()[0].getAttribute('aria-pressed')==='true','应显示默认色和八种节点边框颜色');
  colors()[1].focus();
  colors()[1].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert(document.activeElement===colors()[2]&&documentFile.source===original,'方向键只切换颜色焦点');
  colors()[2].click();await settle();await state.queue.drain();
  assert(documentFile.source.includes('style O stroke:'+colors()[2].value)&&colors()[2].getAttribute('aria-pressed')==='true','节点边框颜色应保存并选中');
  const url=viewer.querySelector('.markdown-mermaid-expanded image').getAttribute('href');
  const svg=await (await fetch(url)).text();
  const shape=new DOMParser().parseFromString(svg,'image/svg+xml').querySelector('.pele-node[data-id="O"] rect');
  assert(shape.getAttribute('style').includes('stroke:'+colors()[2].value)&&!shape.style.fill,'只应修改所选节点的边框');
  await openDocument('根.md');await openDocument(path);await settle();await open();inspectONH();
  assert(colors()[2].getAttribute('aria-pressed')==='true','重开应保留颜色');
  colors()[0].click();await settle();await state.queue.drain();
  assert(documentFile.source===original,'默认色应恢复原文');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: flowchart node colors'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
