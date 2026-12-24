export function bindMarkdownZoom(page,label,{compact,blocked}){
  let offset=0;
  function sync(){
    const size=(compact()?15:16)+offset;
    page.toggleAttribute('data-zoomed',offset!==0);
    page.style.setProperty('--md-font-size',offset?size+'px':'');
    page.style.setProperty('--md-code-size',offset?13+offset+'px':'');
    page.style.setProperty('--md-mermaid-size',offset?12+offset+'px':'');
    page.style.setProperty('--md-table-size',offset?14+offset+'px':'');
    label.hidden=offset===0;
    label.textContent=offset?size+'px':'';
  }
  page.ownerDocument.addEventListener('keydown',event=>{
    if(page.hidden||event.defaultPrevented||event.isComposing||event.keyCode===229||!event.metaKey||event.ctrlKey||event.altKey)return;
    const grow=event.key==='+'||event.key==='=';
    if(!grow&&(event.shiftKey||!['-','0'].includes(event.key)))return;
    if(blocked())return;
    event.preventDefault();
    event.stopPropagation();
    const editor=page.querySelector('.vditor-ir>.vditor-reset');
    const anchor=editor?.scrollTop?readingAnchor(editor):null;
    offset=grow?offset+1:event.key==='0'?0:Math.max(-5,offset-1);
    sync();
    if(anchor)editor.scrollTop+=anchor.element.getBoundingClientRect().top-anchor.top;
  },true);
  return sync;
}

function readingAnchor(editor){
  const rect=editor.getBoundingClientRect();
  const x=rect.left+rect.width/2;
  for(let y=rect.top+rect.height/3;y<rect.bottom;y+=16){
    const element=editor.ownerDocument.elementFromPoint(x,y);
    if(element&&element!==editor&&editor.contains(element)){
      return {element,top:element.getBoundingClientRect().top};
    }
  }
  return null;
}
