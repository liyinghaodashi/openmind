try{
  const source='```\npublic boolean pushAccessRefreshData(AccessRefreshDataDTO dto) {\n    String url = dto.getUrl();\n}\n```\n';
  const options={session:'code-language',path:'代码语言.md',reset:true};
  applySnapshot({...options,version:1,source,root:{id:'r',label:'',children:[]}},{resetView:true});
  markdown.setReadOnly(false);
  markdown.onBeforeInput=()=>true;
  markdown.onInput=()=>{};
  const select=element=>{
    markdown.editable.focus();
    const range=document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  };
  const code=markdown.editable.querySelector('pre code');
  if(markdown.editable.querySelector('[data-type="code-block-info"]').getClientRects().length)throw new Error("Idle language field visible");
  select(code);
  code.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  await new Promise(resolve=>setTimeout(resolve,200));
  const info=markdown.editable.querySelector('[data-type="code-block-info"]');
  if(info.getBoundingClientRect().width<1)throw new Error('Empty language field is hidden');
  if(getComputedStyle(info).color!==getComputedStyle(code).color)throw new Error('Focused language name must match the code text color');
  select(info);
  document.execCommand('insertText',false,'java');
  const saved=markdown.currentSource();
  if(saved.trimEnd()!==source.replace('```\n','```java\n').trimEnd())throw new Error(JSON.stringify(saved));
  await new Promise(resolve=>setTimeout(resolve,180));
  if(![...(CSS.highlights.get('md-function')||[])].some(range=>range.toString()==='pushAccessRefreshData'))throw new Error('Typing the language must immediately color the code');
  markdown.load(saved,options);
  if(markdown.editable.querySelector('[data-type="code-block-info"]').textContent.trim().replaceAll('\u200b','')!=='java')throw new Error('Language lost on reload');
  await new Promise(resolve=>setTimeout(resolve,180));
  const block=markdown.editable.querySelector('[data-type="code-block"]');
  select(block.querySelector('pre code'));
  await new Promise(resolve=>setTimeout(resolve,80));
  const field=block.querySelector('[data-type="code-block-info"]').getBoundingClientRect();
  const body=block.querySelector('pre').getBoundingClientRect();
  if(!field.width||field.top<body.top||field.bottom>body.bottom||Math.abs(body.right-field.right-8)>1||block.getBoundingClientRect().bottom!==body.bottom)throw new Error('Language field must fit inside the block at the right');
  markdown.editable.blur();
  if(block.querySelector('[data-type="code-block-info"]').getClientRects().length)throw new Error('Language field visible after blur');
  select(block.querySelector('pre code'));
  await new Promise(resolve=>setTimeout(resolve,80));
  for(const side of ['::before','::after'])if(getComputedStyle(block,side).content!=='none')throw new Error('Fence marker visible');
  for(const [style,word] of [['keyword','public'],['type','boolean'],['type','String'],['function','pushAccessRefreshData']]){
    const ranges=CSS.highlights.get('md-'+style);
    if(!ranges||![...ranges].some(range=>range.toString()===word))throw new Error('Missing '+style+' color on '+word);
  }
  const language=block.querySelector('[data-type="code-block-info"]');
  if(getComputedStyle(language).fontSize!==getComputedStyle(block.querySelector('pre code')).fontSize)throw new Error('Language name must match the code font size');
  if(getComputedStyle(language).color!==getComputedStyle(block.querySelector('pre code')).color)throw new Error('Language name must match the code text color: '+getComputedStyle(language).color+' vs '+getComputedStyle(block.querySelector('pre code')).color);
  select(language);
  document.execCommand('insertText',false,'unknown');
  await new Promise(resolve=>setTimeout(resolve,180));
  if(CSS.highlights.get('md-function').size)throw new Error('Unknown language must clear previous colors');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: edit and reload native code language'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message})}
