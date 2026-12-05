const shapes={
  rect:'步骤',diam:'判断',stadium:'开始／结束','lean-r':'输入／输出'
};

function picker(label,options,change){
  const select=document.createElement('select');
  select.setAttribute('aria-label',label);
  for(const [value,text] of Object.entries(options))select.add(new Option(text,value));
  select.addEventListener('change',()=>change(select.value));
  return select;
}

export function createFlowchartControls(onEdit){
  let selected;
  const shape=picker('节点形状',shapes,value=>{
    if(!selected)return;
    onEdit(source=>append(source,selected.id+'@{ shape: '+value+' }'));
  });
  const append=(source,statement)=>source+(source.endsWith('\n')?'':'\n')+statement+'\n';
  function insert(source,parse){
    const model=parse(source);
    let n=1;
    while(model.nodes.has('node'+n)||model.subgraphLookup.has('node'+n))n++;
    return append(source,'  node'+n+'["节点 '+n+'"]');
  }
  function show(actions,item,add){
    selected=item;
    actions.append(add);
    if(item){
      shape.value=({square:'rect',diamond:'diam',lean_right:'lean-r'})[item.shape]||item.shape||'rect';
      actions.append(shape);
    }
  }
  return {insert,show,setReadOnly(value){shape.disabled=value}};
}
