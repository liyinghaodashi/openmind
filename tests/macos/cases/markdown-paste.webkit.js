try {
  const settle=()=>new Promise(resolve=>setTimeout(resolve,100));
  const source='原文\n',session='paste',path='粘贴.md';
  applySnapshot({session,path,version:1,source,root:{id:'r',label:'',children:[]}},{resetView:true});
  markdown.onInput=()=>{};markdown.onBeforeInput=()=>true;
  const paste=async(initial,selector,plain,html)=>{
    markdown.load(initial,{session,path,reset:true});markdown.setReadOnly(false);
    markdown.editable.focus();
    const element=markdown.editable.querySelector(selector);
    const range=document.createRange();range.selectNodeContents(element);
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
    await settle();
    const transfer=new DataTransfer();transfer.setData('text/plain',plain);transfer.setData('text/html',html);
    element.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
    await settle();
    return markdown.currentSource();
  };
  const assert=(value,message)=>{if(!value)throw new Error(message)};
  const text='if (a < b) {\n    run();\n}';
  const rich='<pre style="background:red"><b>外部样式</b></pre>';
  let result=await paste(source,'p',text,rich);
  assert(result.includes(text)&&!result.includes('原文')&&!result.includes('```'),'Plain paragraph: '+JSON.stringify(result));
  const undo=()=>markdown.editable.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));
  undo();await settle();assert(markdown.currentSource()===source,'Undo: '+markdown.currentSource());
  markdown.editable.dispatchEvent(new KeyboardEvent('keydown',{key:'y',metaKey:true,bubbles:true,cancelable:true}));
  await settle();assert(markdown.currentSource()===result,'Redo: '+markdown.currentSource());
  result=await paste('```js\nold\n```\n','pre code',text,rich);
  assert(result.includes('```js\n'+text+'\n```'),'Code block: '+JSON.stringify(result));
  markdown.pastePlainText=false;
  result=await paste(source,'p','加粗','<b>加粗</b>');
  assert(result.includes('**加粗**'),'Rich paste: '+result);
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: plain paste, selection replacement, code indentation and rich paste'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message+'\n'+error.stack})}
