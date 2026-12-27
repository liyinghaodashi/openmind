const markdown=path=>/\.(md|markdown)$/i.test(path);

export function bindExternalDrop({tree,root,editor,onOpen,onCopy,onError}) {
  let highlight=null;
  function mark(element=null){
    if(highlight===element)return;
    highlight?.classList.remove('file-drop-target');
    highlight=element;
    highlight?.classList.add('file-drop-target');
  }
  function destination(hit){
    if(!hit)return null;
    if(editor.contains(hit))return {open:true};
    if(tree.hidden||(!root.contains(hit)&&!tree.contains(hit)))return null;
    const row=hit.closest('.tree-row');
    if(!row)return {parent:'',element:root};
    if(row.dataset.directory==='true')return {parent:row.dataset.path,element:row};
    const parent=row.dataset.path.split('/').slice(0,-1).join('/');
    return {parent,element:parent?tree.querySelector('.tree-row[data-path="'+CSS.escape(parent)+'"]'):root};
  }

  // Wails supplies absolute paths. Leave image drops to the Markdown editor.
  document.addEventListener('dragover',event=>{
    if(!event.dataTransfer?.types.includes('Files'))return;
    const target=destination(event.target);
    mark(target?.element);
    if(!target)return;
    event.preventDefault();
    event.dataTransfer.dropEffect='copy';
  },true);
  document.addEventListener('dragleave',event=>{
    if(!event.relatedTarget)mark();
  },true);
  window.addEventListener('blur',()=>mark());
  document.addEventListener('drop',event=>{
    mark();
    const files=Array.from(event.dataTransfer?.files||[]);
    if(!files.length)return;
    if(!tree.contains(event.target)&&!root.contains(event.target)&&!files.some(file=>markdown(file.name)))return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);

  window.runtime.EventsOn('wails:file-drop',(x,y,paths)=>{
    mark();
    const target=destination(document.elementFromPoint(x,y));
    if(!target||document.querySelector('dialog[open]'))return;
    const files=paths.filter(path=>path.startsWith('/')&&markdown(path));
    if(!files.length){
      if(!target.open&&paths.some(path=>path.startsWith('/')))onError('请拖入 Markdown 文件');
      return;
    }
    if(target.open)onOpen(files);
    else void onCopy(target.parent,files);
  });
}
