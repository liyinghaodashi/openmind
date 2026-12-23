try{
  const source='# 标题！\n\n1. **中文** [链接](https://example.com) `a+b` 42 😊\n\n```js\nx=1\n```\n\n![alt](data:image/png;base64,AAAA)\n';
  applySnapshot({session:'count',version:1,path:'统计.md',source,root:{id:'r',label:'统计',children:[]}},{resetView:true});
  const assert=(ok,message)=>{if(!ok)throw Error(message)};
  const counter=$('markdown-word-count'),toggle=$('setting-mdWordCount');
  assert(toggle.checked&&counter.getClientRects().length&&counter.textContent==='12 字','Initial count: '+counter.textContent);
  const exported=async()=>{
    const html=await createMarkdownHtml(markdown,'统计',mdWordCountEnabled);
    return new DOMParser().parseFromString(html,'text/html').querySelector('.markdown-word-count')?.textContent;
  };
  assert(await exported()==='12 字','Export count');
  markdown.setReadOnly(false);
  markdown.onInput=()=>{};
  markdown.editable.querySelector('strong').append('好！𠮷');
  markdown.flush();
  assert(counter.textContent==='14 字','Live edit: '+counter.textContent);
  toggle.click();await settings.flush();
  assert(counter.hidden&&!await exported(),'Disable in editor and export');
  markdown.load('新文档。',{session:'next',path:'新.md',reset:true});
  assert(counter.hidden,'Remain hidden on load');
  toggle.click();await settings.flush();
  assert(!counter.hidden&&counter.textContent==='3 字'&&await exported()==='3 字','Re-enable with current document');
  markdown.load('',{session:'next',path:'新.md',reset:true});
  assert(counter.textContent==='0 字','Empty document');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Markdown word count'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message+'\n'+error.stack})}
