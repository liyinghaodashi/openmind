try {
  const path='源/笔记.md', file=window.__fileDragFixture.documents.get(path);
  const source='~~~mermaid\nflowchart LR\nA["执行SQL查询"] -->|第一条| B["发送到MQ"]\nA -.->|第二条| B\nA --> C["拼接"]\n~~~\n';
  file.source=source;
  const frame=()=>new Promise(requestAnimationFrame);
  const assert=(ok,message)=>{if(!ok)throw new Error(message)};
  await openDocument(path);
  const expand=()=>markdown.editable.querySelector('[data-mermaid-preview="ready"] [data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<100&&!expand();i++)await frame();
  expand().click();
  const viewer=document.querySelector('.markdown-code-viewer');
  viewer.querySelector('[data-kind="node"][data-id="A"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const buttons=[...viewer.querySelectorAll('.markdown-remove-connection')];
  const image=viewer.querySelector('.markdown-mermaid-expanded image');
  const base=image.href.baseVal;
  const hover=(button,type)=>button.dispatchEvent(new PointerEvent(type,{pointerType:'mouse'}));
  assert(buttons.length===3,'应有三条可删除的连线');
  for(const [index,button] of buttons.entries()){
    hover(button,'pointerenter');
    const xml=await (await fetch(image.href.baseVal)).text();
    const svg=document.importNode(new DOMParser().parseFromString(xml,'image/svg+xml').documentElement,true);
    document.body.append(svg);
    const edges=[...svg.querySelectorAll('.pele-edge')];
    const red=getComputedStyle(button).color;
    assert(edges.length===3,'预览应保留全部连线');
    for(const [i,edge] of edges.entries()){
      assert((getComputedStyle(edge.querySelector('path')).stroke===red)===(index===i),'只有对应连线应变红');
      assert((getComputedStyle(edge.querySelector('.pele-marker')).fill===red)===(index===i),'箭头颜色应跟随对应连线');
    }
    svg.remove();
    hover(button,'pointerleave');
    assert(image.href.baseVal===base,'移开后应恢复原图');
  }
  assert(file.source===source&&!window.__fileDragFixture.calls.some(([action])=>action==='save'),'悬停应保留原文');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 同起终点的平行连线、分支、箭头及移开恢复'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:String(error)})}
