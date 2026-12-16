const kinds=[
  {value:'block',label:'块图',path:'M3 3h14v5H3z M3 11h5v6H3z M11 11h6v6h-6z'},
  {value:'swimlane',label:'泳道图',path:'M3 3h14v14H3z M3 9.5h14 M7 3v14'},
  {value:'flowchart',label:'流程图',path:'M7 2h6v4H7z M10 6v4 M4.5 13v-3h11v3 M2 13h5v4H2z M13 13h5v4h-5z'},
  {value:'treeView',label:'目录树',path:'M3 3h7 M5 3v13h5 M5 9h5 M12 7h5v4h-5z M12 14h5v4h-5z'},
  {value:'eventmodeling',label:'事件建模图',path:'M2 2h7v4H2z M6 8h8v4H6z M11 14h7v4h-7z M7 6v2 M13 12v2'}
];

function icon(path){
  return '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="'+path+'"/></svg>';
}

let openPicker;
globalThis.document?.addEventListener('pointerdown',event=>{
  if(openPicker&&!openPicker.element.contains(event.target))openPicker.close();
});

export function createMermaidTypePicker(onChoose){
  return createDiagramPicker('图类型','mermaid-type-options',kinds,onChoose);
}

export function createDiagramPicker(name,menuId,items,onChoose,columns=1){
  const element=document.createElement('div');
  element.className='markdown-mermaid-type';
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.setAttribute('aria-haspopup','listbox');
  trigger.setAttribute('aria-expanded','false');
  const menu=document.createElement('div');
  menu.id=menuId;
  if(columns>1)menu.style.setProperty('--picker-columns',columns);
  menu.setAttribute('role','listbox');
  menu.tabIndex=-1;
  menu.setAttribute('aria-label',name);
  menu.hidden=true;
  trigger.setAttribute('aria-controls',menu.id);
  element.append(trigger,menu);
  const options=items.map(kind=>{
    const option=document.createElement('button');
    option.type='button';
    option.tabIndex=-1;
    option.value=kind.value;
    option.setAttribute('role','option');
    if(kind.path)option.innerHTML=icon(kind.path);
    const caption=document.createElement('span');
    caption.textContent=kind.label;
    if(kind.title)option.title=kind.title;
    option.append(caption);
    option.addEventListener('click',()=>{
      close(true);
      if(!trigger.disabled)onChoose(kind.value);
    });
    menu.append(option);
    return option;
  });
  function setValue(value){
    const kind=items.find(kind=>kind.value===value);
    const label=kind?.label||name;
    trigger.innerHTML=(kind?.path?icon(kind.path):'')+'<span></span>'+icon('m6 8 4 4 4-4');
    trigger.querySelector('span').textContent=kind?.caption||label;
    trigger.setAttribute('aria-label',kind?name+'：'+label:label);
    for(const option of options)option.setAttribute('aria-selected',String(option.value===value));
  }
  function open(){
    if(!options.length||trigger.disabled)return;
    openPicker?.close();
    openPicker={element,close};
    menu.hidden=false;
    trigger.setAttribute('aria-expanded','true');
    (options.find(option=>option.getAttribute('aria-selected')==='true')||options[0]).focus();
  }
  function close(restoreFocus=false){
    if(openPicker?.element===element)openPicker=undefined;
    menu.hidden=true;
    trigger.setAttribute('aria-expanded','false');
    if(restoreFocus)trigger.focus();
  }
  trigger.addEventListener('click',()=>menu.hidden?open():close());
  element.addEventListener('keydown',event=>{
    if(event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return;
    if(event.key==='Escape'&&!menu.hidden){
      event.preventDefault();event.stopPropagation();close(true);
      return;
    }
    if(menu.hidden&&element.closest('.markdown-lane-actions')&&['ArrowLeft','ArrowRight'].includes(event.key))return;
    const step={ArrowDown:columns,ArrowRight:1,ArrowUp:-columns,ArrowLeft:-1}[event.key];
    if(!step)return;
    event.preventDefault();event.stopPropagation();
    if(menu.hidden){open();return}
    const index=options.indexOf(document.activeElement);
    options[(index+step+options.length)%options.length].focus();
  });
  element.addEventListener('focusout',event=>{if(!element.contains(event.relatedTarget))close()});
  return {element,trigger,setValue,close};
}
