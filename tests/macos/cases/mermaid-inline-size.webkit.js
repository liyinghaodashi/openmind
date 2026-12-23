try{
  const path='源/笔记.md',file=window.__fileDragFixture.documents.get(path);
  const tree='treeView-beta\n  project/ ## 业务模块\n'+Array.from({length:23},(_,i)=>'    service'+i+'/ ## 业务接口').join('\n');
  const gantt='gantt\ntitle 项目计划\nsection 研发\n开发 :a, 2025-01-01, 4d';
  const original=file.source=[tree,gantt].map(source=>'~~~mermaid\n'+source+'\n~~~').join('\n\n')+'\n';
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  await openDocument(path);
  const ready=()=>markdown.editable.querySelectorAll('[data-mermaid-preview="ready"]');
  for(let i=0;i<60&&ready().length<2;i++)await settle();
  const [block,plan]=ready();
  assert(block&&plan,'目录树或甘特图预览未加载');
  async function readSvg(block){
    const url=block.style.getPropertyValue('--mermaid-image').match(/blob:[^"')]+/)[0];
    return new DOMParser().parseFromString(await (await fetch(url)).text(),'image/svg+xml').documentElement;
  }
  const svg=await readSvg(block);
  const {width,height}=svg.viewBox.baseVal;
  const pre=block.querySelector('pre');
  const style=getComputedStyle(pre,'::before');
  const size=()=>parseFloat(svg.style.fontSize)*Math.min(parseFloat(style.width)/width,parseFloat(style.height)/height);
  const full=size(),fullHeight=style.height;
  assert(Math.abs(full-12)<0.01,'目录树原高 '+height+'px，预览高 '+style.height+'，字号 '+full+'px');
  assert(pre.scrollWidth===pre.clientWidth,'可容纳的目录树不应横向滚动');
  block.style.width='140px';
  await settle();
  const narrow=size();
  assert(Math.abs(narrow-12)<0.01&&pre.scrollWidth>pre.clientWidth,'窄窗口应保留可读字号并允许横向滚动');
  pre.scrollLeft=pre.scrollWidth;
  assert(pre.scrollLeft>0&&block.scrollWidth===block.clientWidth,'超宽图只能在图内滚动');
  const planSvg=await readSvg(plan);
  const planStyle=getComputedStyle(plan.querySelector('pre'),'::before');
  const smallest=Math.min(...[...planSvg.querySelectorAll('[font-size]')].map(node=>Number(node.getAttribute('font-size'))));
  assert(Math.abs(smallest*parseFloat(planStyle.width)/planSvg.viewBox.baseVal.width-12)<0.01,'甘特图最小标注应为 12px');
  assert(markdown.currentSource()===original,'预览不应改写文档');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 目录树预览文字 '+full.toFixed(2)+'px，预览高 '+fullHeight+'，窄窗口 '+narrow.toFixed(2)+'px'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message+' '+error.stack})}
