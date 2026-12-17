import {workspacePath} from './split-view.js';

export function createRecentFiles(storage){
  const key='openmind.recentFiles';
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
  function close(){
    list.hidden=true;
    toggle.setAttribute('aria-expanded','false');
  }
  function show(){
    const files=history.read();
    const names=files.map(path=>path.split('/').pop());
    list.replaceChildren(...files.map((path,index)=>{
      const row=document.createElement('button');
      row.type='button';
      row.title=path;
      row.textContent=names[index];
      if(names.indexOf(names[index])!==names.lastIndexOf(names[index])){
        const folder=document.createElement('small');
        folder.textContent=path.slice(0,path.lastIndexOf('/'))||'/';
        row.append(folder);
      }
      if(path===current())row.setAttribute('aria-current','true');
      row.onclick=()=>{close();open(path)};
      return row;
    }));
    if(!files.length)list.textContent='暂无最近打开的文件';
    list.hidden=false;
    toggle.setAttribute('aria-expanded','true');
    const rect=toggle.getBoundingClientRect();
    list.style.left=Math.min(rect.left,window.innerWidth-list.offsetWidth-8)+'px';
    list.style.top=rect.bottom+5+'px';
  }
  toggle.onclick=()=>list.hidden?show():close();
  function outside(event){
    if(!list.hidden&&!toggle.contains(event.target)&&!list.contains(event.target))close();
  }
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside);
  window.addEventListener('blur',close);
  window.addEventListener('resize',close);
  document.addEventListener('keydown',event=>{
    if(list.hidden)return;
    if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();close();toggle.focus();
      return;
    }
    if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const rows=[...list.children];
    if(!rows.length)return;
    const index=rows.indexOf(document.activeElement);
    const next=['ArrowDown','ArrowRight'].includes(event.key)?index+1:(index<0?rows.length:index)-1;
    rows[(next+rows.length)%rows.length]?.focus();
  },true);
}
