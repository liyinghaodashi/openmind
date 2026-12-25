try {
  const path='源/笔记.md';
  const file=window.__fileDragFixture.documents.get(path);
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const check=(ok,message)=>{if(!ok)throw new Error(message)};
  file.source='~~~mermaid\nflowchart LR\nsubgraph steel[炼钢]\nA --> B\nend\nsubgraph raw[原料]\nC -->|共享文件夹| D[原料文件采集计算机]\nE --> D\nend\nsubgraph product[成材]\nF --> G\nend\nB --> Z\nD --> Z\nG --> Z\n~~~\n';
  await openDocument(path);
  const expand=()=>markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!expand();i++)await settle();
  expand().click();
  const viewer=document.querySelector('.markdown-code-viewer');
  const hit=id=>viewer.querySelector('[data-id="'+id+'"][data-kind]');
  const box=id=>hit(id).getBoundingClientRect();
  function checkAligned(start,end){
    const reference=box('raw');
    for(const id of ['steel','product']){
      const rect=box(id);
      check(Math.abs(rect[start]-reference[start])<0.1&&Math.abs(rect[end]-reference[end])<0.1,'分区边界应对齐 '+id);
    }
  }
  checkAligned('left','right');
  hit('steel').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const original=markdown.currentSource();
  async function choose(value,label){
    viewer.querySelector('.markdown-flow-position [aria-haspopup]').click();
    const option=viewer.querySelector('.markdown-flow-position [role=option][value="'+value+'"]');
    check(option?.textContent===label,'未找到选项 '+label);
    option.click();
    await settle();
    await state.queue.drain();
  }
  await choose('after:raw','排在 原料 下方');
  checkAligned('left','right');
  check(box('steel').right<box('Z').left,'外部节点应保留在分区之外');
  check(file.source.includes('%% openmind-after steel raw'),'应保存分区位置');
  check(box('steel').top>box('raw').bottom,'炼钢应在原料下方');
  check(box('A').right<box('B').left&&box('A').top>box('steel').top&&box('B').bottom<box('steel').bottom,'分区内应保持横向排列');
  await choose('before:raw','排在 原料 上方');
  check(box('steel').bottom<box('raw').top,'炼钢应在原料上方');
  await choose('','自动布局');
  check(markdown.currentSource()===original,'重置应还原原文');
  viewer.querySelector('.markdown-flow-direction').click();
  await settle();
  await choose('after:raw','排在 原料 右侧');
  checkAligned('top','bottom');
  check(box('steel').left>box('raw').right,'纵向图应支持左右排列');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 分区整体排序和恢复自动布局'});
} catch(error) {
  window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message});
}
