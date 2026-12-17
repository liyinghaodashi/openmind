import {workspacePath} from './split-view.js';

const key='openmind.recentFiles';

export function createRecentFiles(storage,onChange=()=>{}){
  let files=[],memoryOnly=false;
  function read(){
    if(memoryOnly)return files;
    try{
      const saved=JSON.parse(storage().getItem(key));
      if(Array.isArray(saved))files=saved.filter(path=>typeof path==='string'&&path).slice(0,4);
    }catch{}
    return files;
  }
  function save(paths){
    files=[...new Set(paths)].slice(0,4);
    try{storage().setItem(key,JSON.stringify(files))}catch{memoryOnly=true}
    queueMicrotask(onChange);
  }
  return {
    read,
    record(snapshot){
      const path=workspacePath(snapshot.workspaceRoot,snapshot.path);
      if(path)save([path,...read()]);
    },
    relocate(root,from,to){
      const oldPath=workspacePath(root,from);
      const newPath=workspacePath(root,to);
      save(read().flatMap(path=>{
        if(path!==oldPath&&!path.startsWith(oldPath+'/'))return [path];
        return newPath?[newPath+path.slice(oldPath.length)]:[];
      }));
    }
  };
}

export function bindRecentFiles({toggle,list,history,current,open}){
  function render(){
    if(list.hidden)return;
    const files=history.read();
    const names=files.map(path=>path.split('/').pop());
    const focused=list.contains(document.activeElement)?document.activeElement.title:null;
    list.replaceChildren(...files.map((path,index)=>{
      const button=document.createElement('button');
      button.type='button';
      button.title=path;
      const name=names[index];
      const duplicate=names.indexOf(name)!==names.lastIndexOf(name);
      button.textContent=duplicate?path.split('/').slice(-2).join('/'):name;
      if(path===current())button.setAttribute('aria-current','true');
      button.onclick=()=>{close();open(path)};
      return button;
    }));
    if(!files.length)list.textContent='暂无最近打开的文件';
    if(focused)Array.from(list.children).find(button=>button.title===focused)?.focus();
  }
  const control=toggle.parentElement;
  function close(){
    list.hidden=true;
    toggle.setAttribute('aria-expanded','false');
  }
  function outside(event){
    if(!list.hidden&&!control.contains(event.target))close();
  }
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside);
  window.addEventListener('blur',close);
  toggle.onclick=event=>{
    if(!list.hidden){close();return}
    list.classList.toggle('fade',event.detail>0);
    list.hidden=false;
    toggle.setAttribute('aria-expanded','true');
    toggle.focus({preventScroll:true});
    render();
  };
  window.addEventListener('storage',event=>{
    if(event.key===key)render();
  });
  control.addEventListener('keydown',event=>{
    if(list.hidden)return;
    if(event.key==='Escape'){
      close();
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
  return render;
}
