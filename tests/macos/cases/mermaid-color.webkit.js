try{
  const path='源/笔记.md',documentFile=window.__fileDragFixture.documents.get(path);
  const equipment='graph LR\nQ[量热仪] -->|共享文件夹| B[原料文件采集计算机]\nF[工分仪] -->|共享文件夹| B\nA[ICP] -->|共享文件夹| B\nB --> Z[collect]\nO[ONH] --> Z\nsubgraph service\n  biz[业务]\nend\nO -.-> biz\nQ --> O';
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
  const root=new DOMParser().parseFromString(svg,'image/svg+xml');
  const shape=root.querySelector('.pele-node[data-id="O"] rect');
  assert(shape.getAttribute('style').includes('stroke:'+colors()[2].value)&&!shape.style.fill,'只应修改所选节点的边框');
  const outgoing=root.querySelectorAll('.pele-edge[data-id^="L_O_"]');
  assert(outgoing.length===2,'应有普通出线和跨分区虚线');
  for(const edge of outgoing){
    assert(edge.style.stroke===shape.style.stroke&&edge.querySelector('.pele-marker').style.fill===shape.style.stroke,'出线与箭头应跟随起点边框');
  }
  assert(!root.querySelector('.pele-edge[data-id="L_Q_O_0"]').style.stroke,'入线应保持起点颜色');
  assert(!documentFile.source.includes('linkStyle'),'自动跟色无需写入连线序号');
  await openDocument('根.md');await openDocument(path);await settle();await open();inspectONH();
  assert(colors()[2].getAttribute('aria-pressed')==='true','重开应保留颜色');
  colors()[0].click();await settle();await state.queue.drain();
  assert(documentFile.source===original,'默认色应恢复原文');
  const selectGroup=()=>viewer.querySelector('[data-kind="group"][data-id="service"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  selectGroup();
  assert(colors().length===9&&viewer.querySelector('.markdown-flow-color h2').textContent==='分区颜色','分区只显示一组色板');
  const choose=async index=>{
    const button=colors()[index];
    button.focus();button.click();await settle();await state.queue.drain();
    assert(colors()[index].getAttribute('aria-pressed')==='true','分区色板应更新选中项');
    return button.value;
  };
  const border=await choose(6);
  const background=border.slice(0,7)+'1a';
  const coloredUrl=viewer.querySelector('.markdown-mermaid-expanded image').getAttribute('href');
  const colored=new DOMParser().parseFromString(await (await fetch(coloredUrl)).text(),'image/svg+xml');
  const rect=colored.querySelector('.pele-cluster[data-id="service"] rect');
  assert(rect.getAttribute('style').includes('stroke:'+border)&&border.endsWith('a6'),'分区边框应半透明');
  assert(rect.getAttribute('style').includes('fill:'+background)&&background.endsWith('1a'),'分区背景应为浅色');
  assert(!colored.querySelector('.pele-node[data-id="biz"] rect').style.fill,'不应改变分区内节点');
  await openDocument('根.md');await openDocument(path);await settle();await open();selectGroup();
  assert(colors()[6].getAttribute('aria-pressed')==='true','重开应保留分区颜色');
  const saved=documentFile.source;
  await choose(3);
  colors()[3].dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));
  await settle();await state.queue.drain();
  assert(documentFile.source===saved,'一次撤销应同时恢复边框和背景');
  await choose(0);
  assert(documentFile.source===original,'恢复分区默认色应还原源码');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: flowchart node and section colors'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
