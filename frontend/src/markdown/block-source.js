import {appendBlockChild,blockCells,layoutBlock} from './block-layout.js';

const shapes=new Map([['square',['[',']']],['round',['(',')']],['diamond',['{','}']],['circle',['((', '))']]]);

function declaration(id,shape,label){
  const [left,right]=shapes.get(shape);
  return `${id}${left}"${label}"${right}`;
}

function locate(lines,header,id,allowNested=false){
  const node=/([\w-]+)(?:\["([^"]*)"\]|\(\("([^"]*)"\)\)|\("([^"]*)"\)|\{"([^"]*)"\})?(:\d+)?(?=\s|$)/gy;
  const edge=/^([\w-]+?)\s*(?:[-=.]+\s*"[^"]*"\s*)?<?[-=.]+>?\s*([\w-]+)$/;
  let target,columns,depth=0;
  const edges=[];
  for(let i=header+1;i<lines.length;i++){
    const line=lines[i],text=line.trim();
    if(!text||text.startsWith('%%'))continue;
    if(allowNested&&/^(?:style|class|classDef)\s/.test(text))continue;
    if((text.match(/"/g)?.length??0)%2)return null;
    if(/^block(?:$|:)/.test(text)){depth++;continue}
    if(text==='end'){depth--;continue}
    if(/^columns\s+(auto|\d+)$/.test(text)){
      if(!depth){if(columns!==undefined)return null;columns=i}
      continue;
    }
    const link=text.match(edge);
    if(link&&(link[1]===id||link[2]===id)){edges.push(i);continue}
    if(!id||!text.includes(id))continue;
    const token=line.replace(/"[^"]*"/g,'').split(/[^\w-]+/);
    if(!token.includes(id))continue;
    let start=line.search(/\S/);
    while(start<line.length){
      node.lastIndex=start;
      const match=node.exec(line);
      if(!match)return null;
      if(match[1]===id){
        if(target||(depth&&!allowNested))return null;
        target={i,start,end:node.lastIndex,span:match[6]??'',label:match.slice(2,6).find(s=>s!==undefined)??id};
      }
      start=node.lastIndex;
      while(/\s/.test(line[start]??''))start++;
    }
  }
  return depth?null:{target,columns,edges};
}

function parentOf(group,id){
  for(const child of group.children){
    if(child.id===id)return group;
    const parent=parentOf(child,id);
    if(parent)return parent;
  }
}

function joinQuotedLines(lines,header,newline){
  for(let i=header+1;i<lines.length;i++){
    if(lines[i].trimStart().startsWith('%%'))continue;
    while((lines[i].match(/"/g)?.length??0)%2){
      if(i+1===lines.length)return false;
      lines[i]+=newline+lines.splice(i+1,1)[0];
    }
  }
  return true;
}

function stackBelow(lines,header,newline,model,parse,id,anchor){
  if(!anchor||id===anchor)return null;
  const from=locate(lines,header,id,true)?.target;
  const parent=parentOf(model.root,anchor);
  if(!from||!parent)return null;
  const original=lines[from.i];
  const moved=original.slice(from.start,from.end-from.span.length);
  const rest=original.slice(from.end);
  lines[from.i]=rest.trim()?original.slice(0,from.start)+rest.trimStart():original.slice(0,from.start).trimEnd();
  if(!lines[from.i])lines.splice(from.i,1);
  const to=locate(lines,header,anchor,true)?.target;
  if(!to)return null;
  const line=lines[to.i],indent=line.match(/^\s*/)[0];
  const before=line.slice(0,to.start).trimEnd(),after=line.slice(to.end).trimStart();
  const join=parent!==model.root&&parent.columns===1;
  const group=[];
  if(before)group.push(before);
  if(join){
    group.push(indent+line.slice(to.start,to.end),indent+moved);
  }else{
    let n=1;
    while(model.byId.has('column'+n))n++;
    group.push(indent+'block:column'+n+to.span,indent+'  columns 1',
      indent+'  '+line.slice(to.start,to.end-to.span.length),indent+'  '+moved,indent+'end');
  }
  if(after)group.push(indent+after);
  lines.splice(to.i,1,...group);
  const next=lines.join(newline),result=parse(next);
  const column=parentOf(result.root,anchor);
  if(column?.columns!==1||column.children[column.children.findIndex(node=>node.id===anchor)+1]?.id!==id)return null;
  if(JSON.stringify(model.edges)!==JSON.stringify(result.edges))return null;
  for(const [key,node] of model.byId){
    if(node.type==='space')continue;
    const updated=result.byId.get(key);
    if(!updated||updated.type!==node.type||updated.label!==node.label)return null;
  }
  return next;
}

function swapNodes(lines,header,newline,model,parse,id,anchor){
  if(!anchor||id===anchor)return null;
  const parent=parentOf(model.root,id);
  if(!parent||parent!==parentOf(model.root,anchor))return null;
  const cells=blockCells(parent);
  const first=cells.get(id),second=cells.get(anchor);
  if(!first||!second)return null;
  const clipped=first.width!==model.byId.get(id).widthInColumns||second.width!==model.byId.get(anchor).widthInColumns;
  if(clipped||(first.width!==second.width&&first.y!==second.y)){
    return layoutBlock(lines,header,newline,model,parse,{type:'swap',id,anchor});
  }
  const from=locate(lines,header,id,true)?.target,to=locate(lines,header,anchor,true)?.target;
  if(!from||!to)return null;
  const a=lines[from.i].slice(from.start,from.end),b=lines[to.i].slice(to.start,to.end);
  const changes=[[from,b],[to,a]].sort(([left],[right])=>right.i-left.i||right.start-left.start);
  for(const [{i,start,end},value] of changes)lines[i]=lines[i].slice(0,start)+value+lines[i].slice(end);
  const next=lines.join(newline),result=parse(next);
  const before=parent.children.map(n=>n.id===id?anchor:n.id===anchor?id:n.id);
  const after=parentOf(result.root,id).children.map(n=>n.id);
  if(JSON.stringify(before)!==JSON.stringify(after)||JSON.stringify(model.edges)!==JSON.stringify(result.edges))return null;
  return next;
}

export function editBlock(source,parse,action){
  try{
    const {type,id,shape='square',label,value}=action;
    const newline=source.includes('\r\n')?'\r\n':'\n';
    const lines=source.split(newline);
    const header=lines.findIndex(line=>/^\s*block(?:-beta)?\s*$/.test(line));
    if(header<0)return null;
    const empty=lines.slice(header+1).every(line=>!line.trim()||line.trimStart().startsWith('%%'));
    const model=parse(empty?source+newline+'columns auto':source);
    if(model.type!=='block')return null;
    if(['add','orientation','sort','ungroup','stack','swap','nest','rename'].includes(type)&&!joinQuotedLines(lines,header,newline))return null;
    if(type==='swap'&&model.byId.get(action.anchor)?.type==='composite')return layoutBlock(lines,header,newline,model,parse,action);
    if(type==='swap')return swapNodes(lines,header,newline,model,parse,id,action.anchor);
    if(type==='orientation'||type==='sort'||type==='ungroup'||type==='nest')return layoutBlock(lines,header,newline,model,parse,action);
    if(type==='stack')return stackBelow(lines,header,newline,model,parse,id,action.anchor);
    if((type==='add'||type==='shape')&&!shapes.has(shape))return null;
    if(type==='span'||(type==='columns'&&value!=='auto')){
      if(!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(Number(value)))return null;
    }
    const location=locate(lines,header,id,type==='rename');
    if(!location)return null;
    const {target,columns,edges}=location;
    if(type==='add'){
      let n=1;
      while(model.byId.has('B'+n))n++;
      const node=declaration('B'+n,shape,'新节点');
      if(action.parentId!==undefined){
        if(!appendBlockChild(lines,header,model.root,action.parentId,newline,node))return null;
        const next=lines.join(newline);
        return parse(next).byId.get(action.parentId)?.children?.at(-1)?.id==='B'+n?next:null;
      }
      const indent=lines.slice(header+1).find(line=>line.trim())?.match(/^\s*/)[0]??'  ';
      lines.splice(lines.length-Number(source.endsWith('\n')),0,indent+node);
    }else if(type==='columns'){
      if(columns===undefined)lines.splice(header+1,0,'  columns '+value);
      else lines[columns]=lines[columns].replace(/auto|\d+/,String(value));
    }else{
      const item=model.byId.get(id);
      if(!target||!item||!(item.type==='na'||shapes.has(item.type)))return null;
      const {i,start,end,span}=target,line=lines[i];
      let replacement;
      if(type==='remove'){
        if(edges.length!==model.edges.filter(e=>e.start===id||e.end===id).length)return null;
        const before=line.slice(0,start),after=line.slice(end);
        lines[i]=after.trim()?before+after.trimStart():before.trimEnd();
        if(!lines[i])edges.push(i);
        for(const index of edges.sort((a,b)=>b-a))lines.splice(index,1);
        if(model.blocks.length===1&&columns===undefined)lines.splice(header+1,0,'  columns auto');
      }else{
        if(type==='rename'){
          if(typeof label!=='string'||!label.trim()||/["\r]/.test(label))return null;
          replacement=declaration(id,item.type==='na'?'square':item.type,label.replaceAll('\n',newline))+span;
        }else if(type==='shape')replacement=declaration(id,shape,target.label)+span;
        else if(type==='span')replacement=line.slice(start,end-span.length)+(Number(value)===1?'':':'+value);
        else return null;
        lines[i]=line.slice(0,start)+replacement+line.slice(end);
      }
    }
    const next=lines.join(newline),result=parse(next);
    if(type==='rename'&&result.byId.get(id)?.label!==label)return null;
    if(type==='remove'&&(result.byId.has(id)||[...model.byId.keys()].some(key=>key!==id&&!result.byId.has(key))))return null;
    if(type==='columns'&&result.root.columns!==(value==='auto'?-1:Number(value)))return null;
    return next;
  }catch{return null}
}
