// Vditor formats whole blocks. Only explicit line breaks divide a paragraph for commands.
function* lineBreaks(paragraph) {
  for(const node of paragraph.childNodes){
    if(node.nodeType===Node.TEXT_NODE){
      for(const match of node.data.matchAll(/\n/g)){
        const range=document.createRange();
        range.setStart(node,match.index);
        range.setEnd(node,match.index+1);
        yield range;
      }
    }else if(node.nodeName==='BR'&&node.nextSibling){
      const range=document.createRange();
      range.selectNode(node);
      yield range;
    }
  }
}

export function prepareOrderedHeading(root,range,start) {
  const item=start.closest('ol > li'),list=item?.parentElement;
  if(list?.parentElement!==root||!item.contains(range.endContainer)||item.querySelector('ul,ol,pre,table,input,blockquote'))return;
  const content=item.querySelector(':scope > p')||item;
  if(content!==item&&item.children.length!==1)return;
  const {startContainer,startOffset,collapsed}=range;
  const number=list.start+Array.prototype.indexOf.call(list.children,item);
  const delimiter=item.dataset.marker?.endsWith(')')?')':'.';
  const line=document.createElement('p');
  line.dataset.block='0';
  line.append(number+delimiter+' ',...content.childNodes);
  list.after(line);
  if(item.nextElementSibling){
    const tail=list.cloneNode(false);
    tail.start=number+1;
    tail.dataset.marker=tail.dataset.style=tail.start+delimiter;
    while(item.nextSibling)tail.append(item.nextSibling);
    line.after(tail);
  }
  item.remove();
  if(!list.children.length)list.remove();
  const selection=window.getSelection();
  if(collapsed&&startContainer===content)selection.collapse(line,startOffset+1);
  else if(collapsed&&line.contains(startContainer))selection.collapse(startContainer,startOffset);
  else selection.collapse(line,line.childNodes.length);
}

export function prepareCommandLine(root,range) {
  const node=range.startContainer;
  const start=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement;
  // Gap spans are caret stops, not paragraphs or empty list items.
  if(!range.collapsed){
    for(const gap of root.querySelectorAll(':scope > [data-paragraph-gap]')){
      if(range.intersectsNode(gap)&&!gap.contains(node)&&!gap.contains(range.endContainer))gap.remove();
    }
  }
  const gap=start.closest('[data-paragraph-gap]');
  if(range.collapsed&&gap?.parentElement===root){
    const line=document.createElement('p');
    line.setAttribute('data-block','0');
    gap.replaceWith(line);
    window.getSelection().collapse(line,0);
    return;
  }
  const paragraph=start.closest('p');
  if(paragraph?.parentElement!==root||!paragraph.contains(range.endContainer))return;
  const startPoint=range.cloneRange(),endPoint=range.cloneRange();
  startPoint.collapse(true);
  endPoint.collapse(false);
  let before,after;
  for(const boundary of lineBreaks(paragraph)){
    if(startPoint.comparePoint(boundary.endContainer,boundary.endOffset)<=0)before=boundary;
    else if(endPoint.comparePoint(boundary.startContainer,boundary.startOffset)>=0){after=boundary;break}
  }
  if(!before&&!after)return;
  // Extract the suffix first so the live selection stays in the original paragraph.
  if(after){
    const suffix=paragraph.cloneNode(false);
    after.deleteContents();
    after.setEnd(paragraph,paragraph.childNodes.length);
    suffix.append(after.extractContents());
    paragraph.after(suffix);
  }
  if(before){
    const prefix=paragraph.cloneNode(false);
    before.deleteContents();
    before.setStart(paragraph,0);
    prefix.append(before.extractContents());
    paragraph.before(prefix);
  }
  if(!paragraph.textContent.replace(/\u200B/g,'')&&!paragraph.children.length){
    paragraph.replaceChildren();
    window.getSelection().collapse(paragraph,0);
  }
}

// Toolbar actions rebuild the block and can move a collapsed caret to its end.
export function rememberLineCaret(root) {
  const selection=window.getSelection();
  if(!selection.isCollapsed||!selection.rangeCount)return;
  const node=selection.anchorNode;
  const paragraph=(node.nodeType===Node.ELEMENT_NODE?node:node.parentElement).closest('p');
  if(paragraph?.parentElement!==root||!paragraph.textContent)return;
  const prefix=selection.getRangeAt(0).cloneRange();
  prefix.setStart(paragraph,0);
  const fragment=prefix.cloneContents();
  fragment.querySelectorAll('.vditor-ir__marker,.vditor-ir__preview').forEach(el=>el.remove());
  const offset=fragment.textContent.replace(/\u200B/g,'').length;
  return ()=>{
    const anchor=selection.anchorNode;
    if(!anchor||!root.contains(anchor))return;
    const block=(anchor.nodeType===Node.ELEMENT_NODE?anchor:anchor.parentElement).closest('h1,h2,h3,h4,h5,li');
    if(!block)return;
    const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
    let remaining=offset;
    for(let text=walker.nextNode();text;text=walker.nextNode()){
      if(text.parentElement.closest('.vditor-ir__marker,.vditor-ir__preview'))continue;
      for(let i=0;i<text.length;i++){
        if(text.data[i]==='\u200B')continue;
        if(!remaining)return selection.collapse(text,i);
        remaining--;
      }
      if(!remaining&&text.length)return selection.collapse(text,text.length);
    }
  };
}
