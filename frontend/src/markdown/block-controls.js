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
    onEdit((source,parse)=>editBlock(source,parse,action),'无法安全修改此块，请检查列数或在原文中编辑。');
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
  function columnControl(nodes,item,readOnly){
    const group=document.createElement('section');
    group.className='markdown-flow-position';
    const title=document.createElement('h2');
    title.textContent='节点布局';
    const choices=nodes.filter(node=>node.id!==item.id).map(node=>{
      const label=node.label.replace(/\s+/g,' ').trim();
      const name=label===node.id?label:label+'（'+node.id+'）';
      return {value:node.id,label:name,title:name};
    });
    const picker=createDiagramPicker('选择同列节点','block-column-options',choices,anchor=>edit({type:'stack',id:item.id,anchor}));
    picker.setValue('');
    picker.trigger.disabled=readOnly||!choices.length;
    group.append(title,picker.element);
    return group;
  }
  return {show,edit,columnControl};
}
