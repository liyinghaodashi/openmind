import {editBlock} from './block-source.js';
import {createDiagramPicker} from './mermaid-type-picker.js';

const sizes=Array.from({length:12},(_,i)=>String(i+1));
const shapes=[
  {value:'square',label:'矩形',path:'M3 5h14v10H3z'},
  {value:'diamond',label:'菱形',path:'M10 2l8 8-8 8-8-8z'},
  {value:'circle',label:'圆形',path:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0'}
];

export function createBlockControls(onEdit){
  function edit(action){
    onEdit((source,parse)=>editBlock(source,parse,action),'无法单独定位该块或保留相关引用，请在原文中编辑。');
  }
  function show(actions,item,add){
    actions.append(add);
    if(!item)return;
    const id=item.id;
    const span=String(item.span||1);
    const choices=sizes.includes(span)?sizes:[...sizes,span];
    const width=createDiagramPicker('跨列','block-span-options',choices.map(value=>({value,label:value,caption:'跨列 '+value})),value=>{
      if(value!==span)edit({type:'span',id,value:Number(value)});
    },4);
    width.setValue(span);
    const current=item.shape==='na'?'square':item.shape;
    const shape=createDiagramPicker('形状','block-shape-options',shapes,value=>{
      if(value!==current)edit({type:'shape',id,shape:value});
    });
    shape.setValue(current);
    width.trigger.disabled=shape.trigger.disabled=add.disabled;
    actions.append(width.element,shape.element);
  }
  let referenceFor;
  function layoutControls({nodes,groups},item,readOnly){
    const layout=document.createElement('div');
    layout.className='markdown-block-layout';
    function section(title){
      const group=document.createElement('section');
      group.className='markdown-flow-position';
      const heading=document.createElement('h2');
      heading.textContent=title;
      group.append(heading);
      layout.append(group);
      return group;
    }
    const directions=document.createElement('div');
    directions.className='markdown-block-directions';
    directions.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
      event.preventDefault();
      const buttons=[...directions.children],step=event.key==='ArrowRight'?1:-1;
      buttons[(buttons.indexOf(event.target)+step+buttons.length)%buttons.length].focus();
    });
    if(item.kind==='group'){
      const current=item.orientation;
      directions.classList.add('block-orientation');
      directions.setAttribute('role','group');
      directions.setAttribute('aria-label','子块排列');
      for(const [value,label] of [['horizontal','左右排列'],['vertical','上下排列']]){
        const button=document.createElement('button');
        button.type='button';
        button.value=value;
        button.textContent=label;
        button.setAttribute('aria-pressed',String(value===current));
        button.addEventListener('click',()=>{
          if(value!==current)edit({type:'orientation',id:item.id,value});
        });
        directions.append(button);
      }
      section('子块排列').append(directions);
      layout.setReadOnly=value=>{
        for(const button of directions.children)button.disabled=value;
      };
      layout.setReadOnly(readOnly);
      return layout;
    }
    const sort=section('节点排序'),group=section('节点分组');
    function option(node){
      const label=node.label.replace(/\s+/g,' ').trim();
      const name=label===node.id?label:label+'（'+node.id+'）';
      return {value:node.id,label:name,title:name,parent:node.parent};
    }
    const choices=nodes.filter(node=>node.id!==item.id).map(option);
    const peers=[...choices,...groups.map(option)].filter(choice=>choice.parent===item.parent);
    let anchor=peers.length===1?peers[0].value:'';
    if(referenceFor?.id===item.id&&peers.some(peer=>peer.value===referenceFor.anchor))anchor=referenceFor.anchor;
    const reference=createDiagramPicker('选择参照节点','block-sort-options',peers,value=>{
      anchor=value;
      referenceFor={id:item.id,anchor};
      reference.setValue(value);
      for(const button of directions.children)button.disabled=false;
    });
    reference.setValue(anchor);
    sort.append(reference.element,directions);
    for(const [side,label] of [['above','上方'],['below','下方'],['left','左侧'],['right','右侧']]){
      const button=document.createElement('button');
      button.type='button';
      button.textContent=label;
      button.value=side;
      button.addEventListener('click',()=>edit({type:'sort',side,id:item.id,anchor}));
      directions.append(button);
    }
    const destinations=groups.filter(group=>group.id!==item.parent?.id).map(option);
    if(item.parent?.id!=='root')destinations.unshift({value:'@root',label:'顶层'});
    const move=createDiagramPicker('移动到容器','block-move-options',destinations,value=>{
      edit({type:'transfer',id:item.id,parentId:value==='@root'?undefined:value});
    });
    move.setValue('');
    if(destinations.length)group.append(move.element);
    const picker=createDiagramPicker('选择分组节点','block-column-options',choices,value=>edit({type:'stack',id:item.id,anchor:value}));
    picker.setValue('');
    group.append(picker.element);
    if(item.parent?.id!=='root'){
      const leave=document.createElement('button');
      leave.type='button';
      leave.className='markdown-block-leave';
      leave.textContent='移出分组';
      leave.addEventListener('click',()=>edit({type:'ungroup',id:item.id}));
      group.append(leave);
    }
    layout.setReadOnly=value=>{
      const leave=group.querySelector('.markdown-block-leave');
      if(leave)leave.disabled=value;
      reference.trigger.disabled=value||!peers.length;
      move.trigger.disabled=value;
      picker.trigger.disabled=value||!choices.length;
      for(const button of directions.children)button.disabled=value||!anchor;
    };
    layout.setReadOnly(readOnly);
    return layout;
  }
  return {show,edit,layoutControls};
}
