try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const diagrams=[
    'block\ncolumns 4\nspace:8 B space:3 C space:3 A',
    'block\ncolumns 1\nB C A',
    'block-beta\ncolumns 4\nspace:10 B space:7 A space:5',
    'block\ncolumns 1\nB space A',
    'block\ncolumns 3\nspace:6\nblock:g\ncolumns 1\nA B\nend\nC\nA -- "调用" --> C'
  ];
  const original=file.source=diagrams.map(source=>'~~~mermaid\n'+source+'\n~~~').join('\n\n')+'\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);
  const ready=()=>markdown.editable.querySelectorAll('[data-mermaid-preview="ready"]');
  for(let i=0;i<60&&ready().length<diagrams.length;i++)await settle();
  const blocks=[...ready()];
  assert(blocks.length===diagrams.length,'块图预览未加载');
  const height=block=>parseFloat(getComputedStyle(block.querySelector('pre'),'::before').height);
  const svg=async block=>{
    const url=block.style.getPropertyValue('--mermaid-image').match(/blob:[^"')]+/)[0];
    return new DOMParser().parseFromString(await (await fetch(url)).text(),'image/svg+xml').documentElement;
  };
  assert(height(blocks[0])===height(blocks[1]),'顶部两空行未裁掉 '+height(blocks[0])+'/'+height(blocks[1]));
  for(const [i,j] of [[0,1],[2,3]]){
    const cropped=await svg(blocks[i]),reference=await svg(blocks[j]);
    for(const key of ['width','height'])assert(cropped.getAttribute(key)===reference.getAttribute(key),'外围裁切后应保留内部空位 '+i+key);
    assert(cropped.getAttribute('viewBox').split(' ').slice(2).join()===reference.getAttribute('viewBox').split(' ').slice(2).join(),'正文 SVG 视口尺寸应同步');
  }
  const group=await svg(blocks[4]);
  const image=new Image();
  image.src=blocks[4].style.getPropertyValue('--mermaid-image').match(/blob:[^"')]+/)[0];
  await image.decode();
  assert(image.naturalHeight===Number(group.getAttribute('height')),'裁切后图片可解码');
  assert(group.querySelector('.pele-cluster')&&group.querySelector('.pele-edge')&&group.textContent.includes('调用'),'保留分组、连线和标签');
  blocks[0].querySelector('[data-type="code-block-close-marker"]').shadowRoot.querySelector('button').click();
  await settle();
  const expanded=document.querySelector('.markdown-mermaid-expanded');
  assert(expanded.getAttribute('viewBox')==='0 0 244 304','工作台应保留原网格');
  assert(markdown.currentSource()===original,'裁切不应改写文档');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 块图正文裁切、内部空位、分组连线和工作台原网格'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message+' '+error.stack})}
