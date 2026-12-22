import {bindListReorder} from './reorder.js';
import {workspacePath} from './split-view.js';

const key='openmind.favoriteFiles';

export function createFavoriteFiles(storage,onChange=()=>{},onStorageError=()=>{}){
  let files=[],memoryOnly=false;
  function read(){
    if(memoryOnly)return files;
    try{
      const saved=JSON.parse(storage().getItem(key)||'[]');
      if(Array.isArray(saved))files=[...new Set(saved.filter(path=>typeof path==='string'&&path))];
    }catch{}
    return files;
  }
  function save(paths){
    files=[...new Set(paths)];
    try{storage().setItem(key,JSON.stringify(files))}
    catch{memoryOnly=true;onStorageError()}
    onChange();
  }
  return {
    read,
    has:path=>read().includes(path),
    toggle(path){
      if(!path)return;
      const paths=read();
      save(paths.includes(path)?paths.filter(item=>item!==path):[...paths,path]);
    },
    remove(path){
      const paths=read();
      if(paths.includes(path))save(paths.filter(item=>item!==path));
    },
    reorder(paths){
      const existing=new Set(read());
      if(paths.length!==existing.size||!paths.every(path=>existing.delete(path)))return;
      save(paths);
    },
    relocate(root,from,to){
      const oldPath=workspacePath(root,from);
      const newPath=workspacePath(root,to);
      const within=path=>path===oldPath||path.startsWith(oldPath+'/');
      const paths=read();
      if(!paths.some(within))return;
      save(paths.flatMap(path=>{
        if(!within(path))return [path];
        return newPath?[newPath+path.slice(oldPath.length)]:[];
      }));
    }
  };
}

function bindFavoriteMenu({menu,list,toggle,favorites}){
  const remove=menu.querySelector('button');
  let target=null;
  function close(){
    menu.hidden=true;
    target=null;
  }
  function show(event){
    const button=event.target.closest('button');
    if(!button)return;
    event.preventDefault();
    event.stopPropagation();
    target=button;
    const rect=button.getBoundingClientRect();
    const keyboard=event.type==='keydown'||(!event.clientX&&!event.clientY);
    menu.hidden=false;
    menu.style.left=Math.max(8,Math.min(keyboard?rect.left:event.clientX,window.innerWidth-menu.offsetWidth-8))+'px';
    menu.style.top=Math.max(8,Math.min(keyboard?rect.bottom:event.clientY,window.innerHeight-menu.offsetHeight-8))+'px';
    remove.focus({preventScroll:true});
  }
  list.addEventListener('contextmenu',show);
  list.addEventListener('keydown',event=>{
    if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10')show(event);
  });
  remove.onclick=()=>{
    if(!target)return;
    const path=target.title;
    close();
    toggle.focus({preventScroll:true});
    favorites.remove(path);
  };
  menu.addEventListener('keydown',event=>{
    if(event.key!=='Escape'&&event.key!=='Tab')return;
    event.preventDefault();
    event.stopPropagation();
    const origin=target;
    close();
    origin?.focus({preventScroll:true});
  });
  function dismiss(event){
    if(target&&!menu.contains(event.target))close();
  }
  document.addEventListener('pointerdown',dismiss,true);
  document.addEventListener('focusin',dismiss);
  list.addEventListener('scroll',close);
  window.addEventListener('blur',close);
  window.addEventListener('resize',close);
  return close;
}

export function bindFavoriteFiles({toggle,list,menu,star,favorites,current,open}){
  const closeMenu=bindFavoriteMenu({menu,list,toggle,favorites});
  const cancelReorder=bindListReorder(list,favorites.reorder,{
    rowFor:target=>target.closest('button'),
    keyFor:row=>row.title
  });
  star.onclick=()=>favorites.remove(current());
  function render(){
    const active=current();
    const files=favorites.read();
    star.hidden=!active||!files.includes(active);
    if(list.hidden||list.inert)return;
    const buttons=Array.from(list.children);
    if(files.length&&files.length===buttons.length&&files.every((path,i)=>path===buttons[i].title)){
      for(const button of buttons){
        if(button.title===active)button.setAttribute('aria-current','true');
        else button.removeAttribute('aria-current');
      }
      return;
    }
    cancelReorder();
    closeMenu();
    const names=files.map(path=>path.split('/').pop());
    const counts=new Map();
    for(const name of names)counts.set(name,(counts.get(name)||0)+1);
    const focused=list.contains(document.activeElement)?document.activeElement.title:null;
    list.replaceChildren(...files.map((path,index)=>{
      const button=document.createElement('button');
      button.type='button';
      button.title=path;
      const name=names[index];
      const duplicate=counts.get(name)>1;
      button.textContent=duplicate?path.split('/').slice(-2).join('/'):name;
      if(path===active)button.setAttribute('aria-current','true');
      button.onclick=()=>open(path);
      return button;
    }));
    if(!files.length)list.textContent='暂无收藏的文档';
    if(focused)Array.from(list.children).find(button=>button.title===focused)?.focus();
  }
  const control=toggle.parentElement;
  let animations=[];
  let viewerOpen=false,restoreExpanded=false;
  function syncViewer(opened){
    if(viewerOpen===opened)return;
    viewerOpen=opened;
    if(opened)restoreExpanded=!list.hidden&&!list.inert;
    if(restoreExpanded) setExpanded(!opened);
  }
  toggle.onclick=event=>{
    restoreExpanded=false;
    toggle.focus({preventScroll:true});
    return setExpanded(list.hidden||list.inert,event.detail>0);
  };
  async function setExpanded(opening,animate=false){
    cancelReorder();
    closeMenu();
    const wasHidden=list.hidden;
    list.hidden=false;
    list.inert=!opening;
    toggle.setAttribute('aria-expanded',String(opening));
    if(opening)render();
    if(!animate){
      animations.forEach(animation=>animation.cancel());
      animations=[];
      list.hidden=!opening;
      return;
    }

    const items=Array.from(list.children).filter(item=>
      item.offsetTop+item.offsetHeight>list.scrollTop&&item.offsetTop<list.scrollTop+list.clientHeight);
    if(!items.length)items.push(list);
    if(!opening)items.reverse();
    const opacity=items.map(item=>wasHidden?0:Number(getComputedStyle(item).opacity));
    const interrupted=animations.length>0;
    animations.forEach(animation=>animation.cancel());
    const running=animations=[];
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      items.forEach((item,index)=>{
        running.push(item.animate([{opacity:opacity[index]},{opacity:opening?1:0}],{
          duration:opening?240:180,delay:interrupted?0:Math.min(index,3)*(opening?40:30),
          easing:'ease-out',fill:'both'
        }));
      });
      await Promise.allSettled(running.map(animation=>animation.finished));
      if(animations!==running)return;
    }
    list.hidden=!opening;
    running.forEach(animation=>animation.cancel());
    animations=[];
  }
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null)render();
  });
  control.addEventListener('keydown',event=>{
    if(list.hidden||list.inert)return;
    if(event.key==='Escape'){
      toggle.focus();
    }else if(['ArrowDown','ArrowUp','ArrowRight','ArrowLeft'].includes(event.key)){
      const buttons=Array.from(list.children);
      if(!buttons.length)return;
      const index=buttons.indexOf(event.target);
      const next=['ArrowDown','ArrowRight'].includes(event.key)?index+1:(index<0?buttons.length:index)-1;
      buttons[(next+buttons.length)%buttons.length].focus();
    }else return;
    event.preventDefault();
    event.stopPropagation();
  });
  return {render,syncViewer};
}
