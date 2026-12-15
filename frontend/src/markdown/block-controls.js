import {editBlock} from './block-source.js';
import {editBlockEdge} from './block-edge.js';

const sizes=Array.from({length:12},(_,i)=>i+1);
const shapes={square:'矩形',round:'圆角矩形',diamond:'菱形',circle:'圆形'};

export function createBlockControls(onEdit){
  function edit(action){
    onEdit((source,parse)=>editBlock(source,parse,action),'无法安全修改此块，请检查列数或在原文中编辑。');
  }
  function edge(action){
    onEdit((source,parse)=>editBlockEdge(source,parse,action),'此连接需要在原文中编辑。');
  }
  function show(actions,item,add,columns){
    function picker(name,values,current,change){
      const select=document.createElement('select');
      select.setAttribute('aria-label',name);
      select.disabled=add.disabled;
      if(!Object.hasOwn(values,current))values[current]=typeof current==='number'?current:'其他';
      for(const [value,label] of Object.entries(values))select.add(new Option(name+' '+label,value));
      select.value=current;
      select.addEventListener('change',()=>{
        const value=select.value;
        select.value=current;
        change(value);
      });
      actions.append(select);
    }
    actions.append(add);
    const choices=Object.fromEntries(sizes.map(n=>[n,n]));
    picker('列数',{...choices,auto:'自动'},columns>0?columns:'auto',value=>edit({type:'columns',value:value==='auto'?value:Number(value)}));
    if(!item)return;
    const id=item.id;
    picker('跨列',choices,item.span||1,value=>edit({type:'span',id,value:Number(value)}));
    picker('形状',{...shapes},item.shape==='na'?'square':item.shape,shape=>edit({type:'shape',id,shape}));
  }
  function addNode(parentId){
    onEdit((source,parse)=>{
      const next=editBlock(source,parse,{type:'add',shape:'square'});
      if(!parentId||!next)return next;
      const end=parse(next).root.children.at(-1)?.id;
      return editBlockEdge(next,parse,{type:'add',start:parentId,end});
    },'无法新建块，请在原文中检查块图结构。');
  }
  return {show,edit,edge,addNode,updateLabel:(source,edge,label,parse)=>editBlockEdge(source,parse,{type:'label',id:edge.id,label})};
}
