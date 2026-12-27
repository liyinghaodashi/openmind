import {setNodeColor} from './flowchart-color.js';
import {removePositions} from './flowchart-position.js';
import {renameSwimlane} from './swimlane-label.js';

export function createSection(source,parse){
  const model=parse(source);
  let n=1;
  while(model.nodes.has('section'+n)||model.subgraphLookup.has('section'+n)||model.subgraphs.some(group=>group.title==='分区 '+n))n++;
  return source+(source.endsWith('\n')?'':'\n')+'  subgraph section'+n+'["分区 '+n+'"]\n  end\n';
}

function sectionRange(lines,id){
  const starts=[];
  for(const [i,line] of lines.entries()){
    const match=/^([ \t]*)subgraph[ \t]+([^\s[;]+)(?:[ \t]*\[.*\])?\s*;?\s*(?:%%.*)?$/.exec(line);
    if(match?.[2]===id)starts.push({start:i,indent:match[1]+'  '});
  }
  if(starts.length!==1)return;
  const {start,indent}=starts[0];
  let depth=1;
  for(let end=start+1;end<lines.length;end++){
    if(/^\s*subgraph\s/.test(lines[end]))depth++;
    if(/^\s*end\s*;?\s*(?:%%.*)?$/.test(lines[end])&&!--depth)return {start,end,indent};
  }
}

export function removeSection(source,id,parse){
  source=setNodeColor(setNodeColor(source,id,'','fill'),id,'');
  const lines=source.split('\n');
  const range=sectionRange(lines,id);
  if(!range)return;
  const model=parse(source);
  if(!model.subgraphLookup.has(id)||model.nodes.has(id))return;
  const {start,end}=range;
  const body=[];
  let depth=0;
  for(const line of lines.slice(start+1,end)){
    if(!depth&&/^\s*direction\s+(?:LR|RL|TB|TD|BT)\s*;?\s*(?:%%.*)?$/i.test(line))continue;
    if(/^\s*subgraph\s/.test(line))depth++;
    if(/^\s*end\s*;?\s*(?:%%.*)?$/.test(line))depth--;
    body.push(line);
  }
  lines.splice(start,end-start+1,...body);
  const next=removePositions(lines.join('\n'),new Set([id]));
  let result;
  try{result=parse(next)}catch{return}
  if(result.subgraphLookup.has(id)||result.subgraphs.length!==model.subgraphs.length-1)return;
  if(result.nodes.size!==model.nodes.size||result.edges.length!==model.edges.length)return;
  for(const [key,node] of model.nodes){
    const updated=result.nodes.get(key);
    if(!updated||updated.text!==node.text||updated.type!==node.type)return;
  }
  if(model.edges.some((edge,i)=>edge.start!==result.edges[i].start||edge.end!==result.edges[i].end||edge.text!==result.edges[i].text))return;
  return next;
}

export function moveToSection(source,id,target,parse){
  const model=parse(source);
  if(!model.nodes.has(id)||!model.subgraphLookup.has(target))return;
  const old=model.subgraphs.find(group=>group.nodes.includes(id));
  if(old?.id===target)return source;
  const lines=source.split('\n');
  try{
    if(old){
      const range=sectionRange(lines,old.id);
      if(!range)return;
      const {start,end,indent}=range;
      const outside=[],keep=new Set();
      // Mermaid 的 linkStyle 按连线顺序索引，移出一条连线时须保持后续连线的相对顺序。
      let movingEdges=false;
      for(let i=start+1;i<end;i++){
        const line=lines[i];
        if(!line.trim()||/^\s*%%/.test(line)||(!movingEdges&&!line.includes(id)))continue;
        const statement=parse('flowchart TD\n'+line);
        if(!statement.nodes.has(id)&&!(movingEdges&&statement.edges.length))continue;
        if(statement.edges.length)movingEdges=true;
        for(const other of statement.nodes.keys())if(other!==id&&old.nodes.includes(other))keep.add(other);
        if(line.trim()!==id)outside.push(line);
        lines[i]=null;
      }
      lines.splice(end+1,0,...outside);
      const inside=lines.slice(start+1,end).filter(line=>line!==null);
      for(const node of keep)inside.push(indent+node);
      lines.splice(start+1,end-start-1,...inside);
    }
    const range=sectionRange(lines,target);
    if(!range)return;
    lines.splice(range.end,0,range.indent+id);
    const next=lines.join('\n');
    const result=parse(next);
    if(!result.subgraphLookup.get(target)?.nodes.includes(id))return;
    if(result.nodes.size!==model.nodes.size||result.edges.length!==model.edges.length)return;
    for(const [key,node] of model.nodes){
      const updated=result.nodes.get(key);
      if(!updated||updated.text!==node.text||updated.type!==node.type)return;
    }
    for(const group of model.subgraphs){
      const members=result.subgraphLookup.get(group.id)?.nodes;
      if(!members||members.includes(id)!==(group.id===target))return;
      const expected=group.nodes.filter(node=>node!==id);
      if(members.length!==expected.length+Number(group.id===target)||expected.some(node=>!members.includes(node)))return;
    }
    if(model.edges.some((edge,i)=>edge.id!==result.edges[i].id||edge.text!==result.edges[i].text))return;
    return next;
  }catch{return}
}

export function sectionEditor(item,disabled,onEdit){
  const heading=document.createElement('h2');
  heading.textContent='分区名称';
  const input=document.createElement('input');
  input.className='markdown-section-name';
  input.setAttribute('aria-label',heading.textContent);
  input.setAttribute('data-native-caret','');
  input.value=item.label;
  input.disabled=disabled;
  input.addEventListener('keydown',event=>{
    event.stopPropagation();
    if(event.isComposing||event.keyCode===229)return;
    if(event.key==='Escape')input.value=item.label;
    if(event.key==='Escape'||event.key==='Enter'){event.preventDefault();input.blur()}
  });
  input.addEventListener('blur',()=>{
    input.value=input.value.trim()||item.label;
    if(input.isConnected&&input.value!==item.label){
      onEdit((source,parse)=>renameSwimlane(source,item.id,input.value,parse),'请在 Mermaid 源码中修改此分区名称。');
    }
  });
  return [heading,input];
}
