export function bindSnapshotMenu(button,list,{call,runtime,toast,errorText,publish}){
  let busy=false,active=false,opened=false,request=0;
  let hoverTimer,leaveTimer;
  function close(){
    clearTimeout(hoverTimer);
    clearTimeout(leaveTimer);
    request++;
    list.hidden=true;
    button.setAttribute('aria-expanded','false');
  }
  function action(label,text,run){
    const item=document.createElement('button');
    item.type='button';
    item.textContent=text;
    item.title=label;
    item.setAttribute('aria-label',label);
    item.onclick=async()=>{
      try{await run()}catch(error){toast(errorText(error))}
    };
    return item;
  }
  async function show(focus=false){
    clearTimeout(hoverTimer);
    clearTimeout(leaveTimer);
    const id=++request;
    try{
      const pages=await call('ListSnapshots');
      if(id!==request||button.hidden)return;
      active=pages.length>0;
      const items=document.createElement('div');
      items.className='snapshot-items';
      if(!active){
        const empty=document.createElement('strong');
        empty.textContent='暂无代理文档';
        items.append(empty);
      }
      for(const {path,url} of pages){
        const row=document.createElement('div');
        const name=path.split('/').pop();
        row.append(
          action(path,name,()=>{close();runtime.BrowserOpenURL(url)}),
          action('复制 '+name+' 的链接','复制链接',async()=>{
            const copied=await runtime.ClipboardSetText(url);
            toast(copied?'链接已复制。':'复制失败。');
          }),
          action('停止代理 '+name,'×',async()=>{
            await call('StopSnapshot',url);
            if(!list.hidden)await show(list.contains(document.activeElement));
          })
        );
        items.append(row);
      }
      list.replaceChildren(items);
      list.hidden=false;
      const rect=button.getBoundingClientRect();
      const center=rect.left+rect.width/2;
      const width=list.offsetWidth;
      const left=Math.max(8,Math.min(center-width/2,innerWidth-width-8));
      list.style.top=rect.bottom+10+'px';
      list.style.left=left+'px';
      list.style.setProperty('--tip-x',center-left+'px');
      button.setAttribute('aria-expanded','true');
      if(focus)list.querySelector('button')?.focus({preventScroll:true});
    }catch(error){toast(errorText(error))}
  }
  button.onclick=async()=>{
    if(busy)return;
    if(!opened)return show();
    close();
    busy=true;
    try{
      const link=await publish();
      if(link){
        active=true;
        runtime.BrowserOpenURL(link.url);
        toast('已发布局域网只读快照，悬停地球图标可复制链接或停止代理。');
      }
    }catch(error){toast(errorText(error))}
    finally{busy=false}
  };
  button.addEventListener('mouseenter',()=>{
    clearTimeout(leaveTimer);
    if(list.hidden&&!busy)hoverTimer=setTimeout(()=>void show(),500);
  });
  list.addEventListener('mouseenter',()=>clearTimeout(leaveTimer));
  function leave(){
    if(list.hidden)close();
    else leaveTimer=setTimeout(close,140);
  }
  button.addEventListener('mouseleave',leave);
  list.addEventListener('mouseleave',leave);
  button.oncontextmenu=event=>{
    event.preventDefault();
    clearTimeout(hoverTimer);
  };
  button.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'){event.preventDefault();void show(true)}
  });
  document.addEventListener('pointerdown',event=>{
    if(!list.contains(event.target)&&!button.contains(event.target))close();
  },true);
  document.addEventListener('keydown',event=>{
    if(list.hidden)return;
    if(event.key==='Escape'){event.preventDefault();close();button.focus();return}
    const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-3,ArrowDown:3}[event.key];
    if(!step||!list.contains(event.target))return;
    event.preventDefault();
    event.stopPropagation();
    const items=[...list.querySelectorAll('button')];
    items[(items.indexOf(event.target)+step+items.length)%items.length].focus();
  },true);
  window.addEventListener('blur',close);
  window.addEventListener('resize',close);
  return {
    get active(){return active},
    setVisible(visible,hasDocument){
      opened=hasDocument;
      button.hidden=!visible;
      if(!visible)close();
    }
  };
}
