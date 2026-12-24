import {createSection} from './flowchart-section.js';

const shapes=[
  ['rect','步骤','M3 5h14v10H3z'],
  ['diam','判断','M10 2l8 8-8 8-8-8z'],
  ['stadium','开始／结束','M7 5h6a5 5 0 0 1 0 10H7a5 5 0 0 1 0-10z'],
  ['lean-r','输入／输出','M6 5h12l-4 10H2z']
];

export function createFlowchartControls(onEdit){
  let selected;
  const section=document.createElement('button');
  section.type='button';
  section.textContent='新建分区';
  section.addEventListener('click',()=>onEdit(createSection));
  const direction=document.createElement('button');
  direction.type='button';
  direction.className='markdown-flow-direction markdown-code-button';
  direction.innerHTML='<svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 8h11m-5-5 5 5-5 5"/></svg>';
  direction.addEventListener('click',()=>{
    onEdit(source=>{
      const header=/^(\s*(?:---[^\S\n]*\n[\s\S]*?\n---(?:\r?\n|$)\s*)?(?:%%[^\n]*(?:\n|$)\s*)*(?:flowchart|graph|swimlane-beta)\b)(?:([ \t]+)(TD|TB|LR|RL|BT)\b)?/i;
      return source.replace(header,(_,prefix,space)=>prefix+(space||' ')+direction.value);
    });
    if(direction.isConnected)direction.focus({preventScroll:true});
  });
  function setDirection(layout,vertical='TD'){
    direction.value=layout==='LR'||layout==='RL'?vertical:'LR';
    direction.setAttribute('aria-label',direction.value==='LR'?'切换为从左到右':'切换为从上到下');
  }
  const group=document.createElement('div');
  group.className='markdown-flow-shapes';
  group.setAttribute('role','group');
  group.setAttribute('aria-label','节点形状');
  const buttons=shapes.map(([value,label,path])=>{
    const button=document.createElement('button');
    button.type='button';
    button.value=value;
    button.innerHTML='<svg aria-hidden="true" viewBox="0 0 20 20"><path d="'+path+'"/></svg>';
    button.append(label);
    button.addEventListener('click',()=>{
      if(!selected||button.getAttribute('aria-pressed')==='true')return;
      onEdit(source=>append(source,selected.id+'@{ shape: '+value+' }'));
      if(button.isConnected)button.focus({preventScroll:true});
    });
    group.append(button);
    return button;
  });
  group.addEventListener('keydown',event=>{
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    event.preventDefault();
    event.stopPropagation();
    const step=event.key==='ArrowRight'?1:-1;
    buttons[(buttons.indexOf(event.target)+step+buttons.length)%buttons.length].focus();
  });
  const append=(source,statement)=>source+(source.endsWith('\n')?'':'\n')+statement+'\n';
  function insert(source,parse,parentId){
    const model=parse(source);
    let n=1;
    while(model.nodes.has('node'+n)||model.subgraphLookup.has('node'+n))n++;
    const node='node'+n;
    const next=append(source,'  '+node+'["节点 '+n+'"]');
    return parentId?append(next,'  '+parentId+' --> '+node):next;
  }
  function show(actions,item,add,layout){
    selected=item;
    setDirection(layout);
    actions.append(add,section);
    if(item?.kind==='node'){
      const current=({square:'rect',diamond:'diam',lean_right:'lean-r'})[item.shape]||item.shape||'rect';
      for(const button of buttons)button.setAttribute('aria-pressed',String(button.value===current));
      actions.append(group);
    }
  }
  return {direction,insert,show,setDirection,setReadOnly(value){for(const button of [direction,section,...buttons])button.disabled=value}};
}
