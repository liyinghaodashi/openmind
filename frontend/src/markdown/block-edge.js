const identifier=/^[\p{L}\p{N}_-]+$/u;
const operators=new Map([['-->',['--','-->']],['-.->',['-.','.->']],['==>',['==','==>']],['---',['--','---']]]);

function connector(operator,label){
  const [left,right]=operators.get(operator);
  return label?`${left} "${label}" ${right}`:operator;
}

export function editBlockEdge(source,parse,action){
  try{
    const model=parse(source);
    if(model.type!=='block')return null;
    const {edges,root,byId}=model;
    const newline=source.includes('\r\n')?'\r\n':'\n';
    const valid=id=>identifier.test(id)&&byId.has(id)&&byId.get(id).type!=='space';
    const sameBlocks=next=>JSON.stringify(next.root)===JSON.stringify(root);
    if(action.type==='add'){
      const {start,end}=action;
      if(!valid(start)||!valid(end)||start===end)return null;
      const line=`${start} --> ${end}`;
      const next=source+(source.endsWith('\n')?line+newline:newline+line);
      const result=parse(next),last=result.edges.at(-1);
      return sameBlocks(result)&&result.edges.length===edges.length+1&&last.start===start&&last.end===end?next:null;
    }
    if(action.type!=='remove'&&action.type!=='label')return null;
    const index=edges.findIndex(edge=>edge.id===action.id);
    if(index<0)return null;
    const {start,end}=edges[index];
    if(!valid(start)||!valid(end))return null;
    const label=action.type==='label'?action.label:'';
    if(typeof label!=='string'||/["\r\n]/.test(label))return null;
    const lines=source.split('\n');
    const pattern=new RegExp(`^([ \\t]*${start}[ \\t]*)(.*?)([ \\t]*${end}[ \\t]*\\r?)$`);
    for(let i=0;i<lines.length;i++){
      const match=pattern.exec(lines[i]);
      if(!match)continue;
      const [,prefix,body,suffix]=match;
      const operator=[...operators.keys()].find(op=>body===op||body===connector(op,edges[index].label));
      if(!operator)continue;
      // Pele 按端点对给重复边编号，用临时标签确认选中的是该行。
      const probe=lines.slice();
      const marker=edges[index].label+'OpenMindEdge';
      probe[i]=prefix+connector(operator,marker)+suffix;
      if(parse(probe.join('\n')).edges[index]?.label!==marker)continue;
      if(action.type==='remove')lines.splice(i,1);
      else lines[i]=prefix+connector(operator,label)+suffix;
      const next=lines.join('\n'),result=parse(next);
      const expected=edges.slice();
      if(action.type==='remove')expected.splice(index,1);
      else expected[index]={...edges[index],label};
      const signature=links=>JSON.stringify(links.map(({id,...edge})=>edge));
      return sameBlocks(result)&&signature(result.edges)===signature(expected)?next:null;
    }
  }catch{return null}
  return null;
}
