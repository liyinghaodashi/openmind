const styles=new Map(Object.entries({
  keyword:'keyword',atrule:'keyword',tag:'keyword',
  'class-name':'type',builtin:'type',boolean:'type',
  function:'function','function-definition':'function',
  operator:'operator',property:'function','attr-name':'type',
  string:'literal','attr-value':'literal',number:'literal',regex:'literal',char:'literal',
  comment:'comment',prolog:'comment',doctype:'comment'
}));

export function tokenRanges(code,grammar,language){
  const walker=document.createTreeWalker(code,NodeFilter.SHOW_TEXT);
  const ranges=[];
  let node=walker.nextNode(),offset=0;
  function visit(token,style){
    if(Array.isArray(token)){for(const child of token)visit(child,style);return}
    if(typeof token!=='string'){
      const primitive=language==='java'&&token.type==='keyword'&&/^(boolean|byte|short|int|long|char|float|double|void)$/.test(token.content);
      visit(token.content,primitive?'type':styles.get(token.type)||style);
      return;
    }
    let length=token.length;
    while(node&&length){
      const count=Math.min(length,node.length-offset);
      if(style&&count){
        const range=document.createRange();
        range.setStart(node,offset);range.setEnd(node,offset+count);
        ranges.push([style,range]);
      }
      length-=count;offset+=count;
      if(offset===node.length){node=walker.nextNode();offset=0}
    }
  }
  visit(Prism.tokenize(code.textContent,grammar));
  return ranges;
}

export const textBlocks='p,li';

export function alertLineRanges(block){
  const ranges=[];
  if(block.closest('[data-type="code-block"],[data-type="html-block"],.pm-html-preview')||!block.textContent.includes('！'))return ranges;
  let atStart=true,alert=false;
  function visit(element){
    for(const node of element.childNodes){
      if(node.nodeType===Node.TEXT_NODE){
        for(const match of node.data.matchAll(/[^\n]+|\n/g)){
          const text=match[0];
          if(text==='\n'){atStart=true;alert=false;continue}
          if(atStart){
            const first=text.replace(/^\u200b+/,'')[0];
            if(!first)continue;
            alert=first==='！';
            atStart=false;
          }
          if(alert){
            const range=node.ownerDocument.createRange();
            range.setStart(node,match.index);
            range.setEnd(node,match.index+text.length);
            ranges.push(['alert',range]);
          }
        }
      }else if(node.nodeName==='BR'){
        atStart=true;alert=false;
      }else if(node.nodeType===Node.ELEMENT_NODE&&!node.matches('p,ul,ol,pre,blockquote,[data-block]')){
        visit(node);
      }
    }
  }
  visit(block);
  return ranges;
}

function blockRanges(block){
  if(block.matches(textBlocks))return alertLineRanges(block);
  const language=block.querySelector('[data-type="code-block-info"]')?.textContent.replaceAll('\u200b','').trim().toLowerCase();
  const grammar=typeof Prism!=='undefined'&&Object.hasOwn(Prism.languages,language)&&Prism.languages[language];
  const code=block.querySelector('pre code');
  return code&&grammar&&typeof grammar==='object'?tokenRanges(code,grammar,language):[];
}

export function bindCodeHighlights(editable){
  if(!window.CSS?.highlights||!window.Highlight)return;
  const selector=textBlocks+',[data-type="code-block"]';
  const painted=new Map(),dirty=new Set();
  let frame,viewVisible=false,visible=false;
  function removeBlock(block){
    for(const [style,range] of painted.get(block)||[])CSS.highlights.get('md-'+style)?.delete(range);
    painted.delete(block);
  }
  function refresh(){
    frame=0;
    for(const block of painted.keys())if(!editable.contains(block))dirty.add(block);
    for(const block of dirty){
      removeBlock(block);
      if(!editable.contains(block))continue;
      const ranges=blockRanges(block);
      if(!ranges.length)continue;
      for(const [style,range] of ranges){
        const name='md-'+style;
        if(!CSS.highlights.has(name))CSS.highlights.set(name,new Highlight());
        CSS.highlights.get(name).add(range);
      }
      painted.set(block,ranges);
    }
    dirty.clear();
  }
  const observer=new MutationObserver(records=>{
    for(const record of records){
      const element=record.target.nodeType===1?record.target:record.target.parentElement;
      const block=element?.closest(selector);
      if(block)dirty.add(block);
      for(const child of record.addedNodes){
        if(child.nodeType!==1)continue;
        if(child.matches(selector))dirty.add(child);
        for(const nested of child.querySelectorAll(selector))dirty.add(nested);
      }
    }
    if(!frame)frame=requestAnimationFrame(refresh);
  });
  function syncVisibility(){
    const next=viewVisible&&!document.querySelector('dialog[open]');
    if(visible===next)return;
    visible=next;
    if(visible){
      observer.observe(editable,{subtree:true,childList:true,characterData:true});
      for(const block of editable.querySelectorAll(selector))dirty.add(block);
      if(dirty.size)frame=requestAnimationFrame(refresh);
    }else{
      observer.disconnect();
      cancelAnimationFrame(frame);
      frame=0;
      dirty.clear();
      for(const block of painted.keys())removeBlock(block);
    }
  }
  const dialogs=new MutationObserver(records=>{
    if(records.some(record=>record.target.localName==='dialog'))syncVisibility();
  });
  dialogs.observe(document.body,{subtree:true,attributeFilter:['open']});
  return function setVisible(next){
    if(viewVisible===next)return;
    viewVisible=next;
    syncVisibility();
  };
}
