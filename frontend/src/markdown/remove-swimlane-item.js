import {removePositions} from './flowchart-position.js';
import {recoverSwimlaneOrder} from './swimlane-order.js';

// Keep surviving declarations in their original syntax, including endpoints
// that were declared inline on a deleted edge.
function pruneStatement(line,removed){
  const tokens=line.match(/"(?:[^"]*)"|\|[^|]*\||\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|(?:<)?(?:-+\.-+|[-=]{2,})[>ox]?|~~~|[^"\[({|<~=\-]+|./g)||[];
  const segments=[''],links=[];
  for(const token of tokens){
    if(/^(?:<?(?:-+\.-+|[-=]{2,})[>ox]?|~~~)$/.test(token)){
      links.push(token);
      segments.push('');
    }else if(token.startsWith('|')&&links.length&&!segments.at(-1).trim()){
      links[links.length-1]+=segments.at(-1)+token;
      segments[segments.length-1]='';
    }else segments[segments.length-1]+=token;
  }
  const deleted=segments.map(part=>removed.has(/^\s*([^\s[({@;:]+)/.exec(part)?.[1]));
  if(!deleted.includes(true))return line;
  const indent=line.match(/^\s*/)[0],remaining=[];
  for(let i=0;i<segments.length;i++){
    if(deleted[i])continue;
    if(i&&!deleted[i-1])remaining[remaining.length-1]+=links[i-1]+segments[i];
    else remaining.push(indent+segments[i].trimStart());
  }
  return remaining.map(part=>part.trimEnd()).join('\n');
}

export function removeSwimlaneItem(source,item,parse){
  source=recoverSwimlaneOrder(source);
  const before=parse(source);
  const removed=new Set([item.id]);
  const lines=source.split('\n');
  if(item.kind==='lane'){
    const group=before.subgraphLookup.get(item.id);
    if(!group)return;
    for(const id of group.nodes)removed.add(id);
    const start=lines.findIndex(line=>/^\s*subgraph\s+([^\s[;]+)/.exec(line)?.[1]===item.id);
    if(start<0)return;
    let end=start+1;
    while(end<lines.length&&!/^\s*end\s*;?\s*(?:%%.*)?$/.test(lines[end])){
      if(/^\s*subgraph\s/.test(lines[end]))return;
      end++;
    }
    if(end===lines.length)return;
    lines.splice(start,end-start+1);
  }
  const output=[];
  let inDiagram=false;
  for(const line of lines){
    if(!inDiagram||/^\s*(?:%%|subgraph\s|end\b)/.test(line)){
      output.push(line);
      if(/^\s*(?:swimlane-beta|flowchart|graph)\b/i.test(line))inDiagram=true;
      continue;
    }
    if(before.type==='flowchart'&&removed.has(/^\s*style\s+(\S+)\s+(?:fill|stroke):\s*#[\da-f]{6}\s*;?\s*$/i.exec(line)?.[1]))continue;
    const next=pruneStatement(line,removed);
    if(next||!line)output.push(next);
  }
  const result=before.type==='flowchart'?removePositions(output.join('\n'),removed):output.join('\n');
  // Compound hand-written statements must never silently change another item.
  try{
    const after=parse(result);
    const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    const nodes=[...before.nodes].filter(([id])=>!removed.has(id));
    if(nodes.length!==after.nodes.size||nodes.some(([id,node])=>!equal(node,after.nodes.get(id))))return;
    const groups=before.subgraphs.filter(group=>!removed.has(group.id));
    if(groups.length!==after.subgraphs.length)return;
    for(const group of groups){
      const other=after.subgraphLookup.get(group.id);
      if(!other)return;
      const members=group.nodes.filter(id=>!removed.has(id)).sort();
      if(!equal({...group,nodes:members},{...other,nodes:[...other.nodes].sort()}))return;
    }
    if(!equal(before.edges.filter(edge=>!removed.has(edge.start)&&!removed.has(edge.end)),after.edges))return;
    if(item.kind==='node'&&/^\s*swimlane-beta\b/im.test(source)){
      const lane=groups.find(group=>group.nodes.includes(item.id));
      const layout=before.edges.filter(edge=>edge.stroke==='invisible');
      const incoming=layout.filter(edge=>edge.end===item.id&&lane?.nodes.includes(edge.start));
      const outgoing=layout.filter(edge=>edge.start===item.id&&lane?.nodes.includes(edge.end));
      if(incoming.length===1&&outgoing.length===1){
        const start=incoming[0].start,end=outgoing[0].end;
        if(start!==end&&!removed.has(start)&&!removed.has(end)&&!after.edges.some(edge=>edge.stroke==='invisible'&&edge.start===start&&edge.end===end)){
          return result+(result.endsWith('\n')?'':'\n')+start+' ~~~ '+end+'\n';
        }
      }
    }
    return result;
  }catch{return}
}
