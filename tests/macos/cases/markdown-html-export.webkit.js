try {
  const assert=(ok,message)=>{if(!ok)throw Error(message)};
  const button=$('export-markdown-html');
  const snapshot=await call('OpenDocument','颜色.mind.md');
  snapshot.path='测试.md';
  snapshot.source='# 示例\n\n[跳转](#同名)\n\n- [x] 已完成\n\n```java\npublic class Demo {}\n```\n\n```mermaid\ngraph TD\nA --> B\n```\n\n#### 同名\n\n'+'内容\n\n'.repeat(25)+'##### 同名';
  applySnapshot(snapshot,{resetView:true});
  assert(!button.hidden,'MD 导出入口');
  let html;
  native.SaveHTML=async(name,content)=>{if(name==='测试.html')html=content;return true};
  await button.onclick();
  assert(html,'调用保存对话框失败 '+$('toast')?.textContent);
  const frame=document.createElement('iframe');
  const loaded=new Promise(resolve=>frame.onload=resolve);
  frame.src=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
  document.body.append(frame);
  await loaded;
  const doc=frame.contentDocument;
  assert(!doc.querySelector('[contenteditable],button,script,input:enabled,textarea,[part=expand-button]'),'存在编辑控件');
  assert(doc.querySelector('input:checked:disabled')&&doc.querySelector('.md-keyword'),'任务列表和高亮');
  const diagram=doc.querySelector('[data-mermaid-preview="ready"]');
  const url=frame.contentWindow.getComputedStyle(diagram.querySelector('pre'),'::before').backgroundImage;
  assert(url.includes('data:image/svg+xml')&&!diagram.querySelector('code'),'图表未内嵌');
  assert(!diagram.querySelector('[data-type="code-block-open-marker"],[data-type="code-block-info"],[data-type="code-block-close-marker"]'),'图表残留代码围栏或语言标签');
  assert(frame.contentWindow.getComputedStyle(diagram).paddingBottom==='0px','图表残留语言标签占位');
  const image=new Image();
  image.src=url.slice(4,-1).replace(/^"|"$/g,'');
  await image.decode();
  const links=doc.querySelectorAll('#document-outline a');
  assert(links.length===3&&links[1].hash!==links[2].hash,'同名标题跳转');
  assert(doc.querySelector('.vditor-reset a').hash===links[1].hash,'正文标题链接');
  links[2].click();
  await new Promise(resolve=>setTimeout(resolve,100));
  assert(doc.querySelector('.vditor-reset').scrollTop>0,'大纲滚动');
  assert(markdown.editable.querySelector('code.language-mermaid'),'导出影响原文');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: MD 只读 HTML 导出、大纲和 Mermaid'});
} catch(error) {
  window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message+'\n'+error.stack});
}
