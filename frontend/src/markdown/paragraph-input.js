export function paragraphBreakBefore(paragraph,caret) {
  let node=caret.startContainer,offset=caret.startOffset;
  if(node===paragraph){
    node=paragraph.childNodes[offset-1];
    offset=node?.length;
  }
  // WebKit can split the newline and the Enter placeholder across text nodes.
  const range=caret.cloneRange();
  let placeholder=false;
  while(node?.nodeType===Node.TEXT_NODE){
    while(offset>0){
      const char=node.data[--offset];
      if(char==='\n'){
        range.setStart(node,offset);
        return range;
      }
      if(char!=='\u200B'||placeholder)return null;
      placeholder=true;
    }
    node=node.previousSibling;
    offset=node?.length;
  }
  if(!node&&paragraph.previousElementSibling?.hasAttribute('data-paragraph-gap'))return paragraph.previousElementSibling;
  return null;
}

export function ensureParagraphGaps(root) {
  for(const gap of root.querySelectorAll(':scope > [data-paragraph-gap]')){
    if(!gap.previousElementSibling?.matches('p')||!gap.nextElementSibling?.matches('p'))gap.remove();
  }
  for(const next of root.querySelectorAll(':scope > p + p')){
    if(!next.previousElementSibling.textContent.trim()||!next.textContent.trim())continue;
    const gap=document.createElement('span');
    gap.setAttribute('data-paragraph-gap','');
    next.before(gap);
  }
}

export function prepareBlankLineInput(root) {
  const selection=window.getSelection();
  if(!selection?.rangeCount)return;
  const points=[[selection.anchorNode,selection.anchorOffset],[selection.focusNode,selection.focusOffset]];
  const gaps=new Set(points.map(([node])=>(node.nodeType===Node.ELEMENT_NODE?node:node.parentElement)?.closest('[data-paragraph-gap]')));
  for(const gap of gaps){
    if(!gap||gap.parentElement!==root)continue;
    const previous=gap.previousElementSibling,next=gap.nextElementSibling;
    previous.append('\n',gap,'\n');
    gap.removeAttribute('data-paragraph-gap');
    for(const point of points){
      if(point[0]===next){point[0]=previous;point[1]+=previous.childNodes.length}
    }
    previous.append(...next.childNodes);
    next.remove();
    selection.setBaseAndExtent(...points[0],...points[1]);
  }
}

function joinParagraphs(gap,separator) {
  const previous=gap.previousElementSibling,next=gap.nextElementSibling;
  previous.append(separator,...next.childNodes);
  gap.remove();
  next.remove();
}

export function deleteParagraphBreak(selection,line) {
  if(line instanceof Range){
    line.deleteContents();
    selection.collapse(line.startContainer,line.startOffset);
  }else{
    const newline=document.createTextNode('\n');
    joinParagraphs(line,newline);
    selection.collapse(newline,1);
  }
}

function atEdge(node,direction) {
  for(let sibling=node[direction];sibling;sibling=sibling[direction]){
    if(sibling.nodeType!==Node.TEXT_NODE||sibling.length)return false;
  }
  return true;
}

// Keep a run of newlines inside one block, as on load. Vditor reparses each
// block independently and trims newlines at the edges of isolated paragraphs.
export function joinExtendedGap(root,inserted) {
  const paragraph=inserted.parentElement;
  if(paragraph?.parentElement!==root||!paragraph.matches('p'))return;
  const before=paragraph.previousElementSibling,after=paragraph.nextElementSibling;
  if(inserted.data.startsWith('\n')&&before?.hasAttribute('data-paragraph-gap')&&atEdge(inserted,'previousSibling')){
    joinParagraphs(before,'\n\n');
  }
  if(/\n\u200B?$/.test(inserted.data)&&after?.hasAttribute('data-paragraph-gap')&&atEdge(inserted,'nextSibling')){
    joinParagraphs(after,'\n\n');
  }
}
