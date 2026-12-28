export function removeSwimlaneConnection(source,start,end,parse,id){
  const matches=edge=>edge.start===start&&edge.end===end&&edge.stroke!=='invisible'&&(!id||edge.id===id);
  const signature=edge=>JSON.stringify([edge.start,edge.end,edge.type,edge.stroke,edge.text]);
  let model=parse(source);
  const lines=source.split('\n');
  for(let i=0;i<lines.length&&model.edges.some(matches);i++){
    const line=lines[i];
    if(!line.includes(start)||!line.includes(end)||line.trimStart().startsWith('%%'))continue;
    for(const link of line.matchAll(/(?:<[-=]+>|<?-+\.+-+>|[-=]{2,}[>ox]?)(?:[ \t]*\|[^|]*\|)?/g)){
      const before=line.slice(0,link.index),after=line.slice(link.index+link[0].length);
      const indent=line.match(/^\s*/)[0];
      const split=before.trimEnd()+'\n'+indent+after.trimStart();
      const simple=before.trim()===start&&after.trim()===end;
      const candidates=simple?['',split]:[split];
      let removed=false;
      for(const replacement of candidates){
        const next=lines.slice();
        if(replacement)next[i]=replacement;
        else next.splice(i,1);
        let checked;
        try{checked=parse(next.join('\n'))}catch{continue}
        if(checked.edges.length!==model.edges.length-1||checked.nodes.size!==model.nodes.size)continue;
        if([...model.nodes].some(([id,node])=>JSON.stringify(checked.nodes.get(id))!==JSON.stringify(node)))continue;
        if(model.subgraphs.some(group=>{
          const members=new Set(checked.subgraphLookup.get(group.id)?.nodes);
          return members.size!==group.nodes.length||group.nodes.some(id=>!members.has(id));
        }))continue;
        const remaining=checked.edges.map(signature);
        const valid=model.edges.some((edge,index)=>{
          if(!matches(edge))return false;
          return model.edges.filter((_,i)=>i!==index).every((other,i)=>signature(other)===remaining[i]);
        });
        if(!valid)continue;
        if(replacement)lines[i]=replacement;
        else lines.splice(i--,1);
        if(id)return lines.join('\n');
        model=checked;
        removed=true;
        break;
      }
      if(removed)break;
    }
  }
  return model.edges.some(matches)?undefined:lines.join('\n');
}
