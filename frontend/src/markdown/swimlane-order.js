// Older workbench deletions left both ends of a broken layout link as bare
// node references. Only recover that pattern inside a workbench-style lane.
export function recoverSwimlaneOrder(source){
  if(!/^\s*swimlane-beta\b/im.test(source))return source;
  const links=new Set([...source.matchAll(/^[ \t]*(node\d+)[ \t]+~~~[ \t]+(node\d+)[ \t]*\r?$/gm)].map(match=>match[1]+' ~~~ '+match[2]));
  return source.replace(/^(\s*subgraph[ \t]+lane\d+\["[^"\n]*"\][ \t]*\r?\n)((?:[ \t]+node\d+[^\n]*\n)+)(?=[ \t]+end\b)/gm,(block,header,body)=>{
    const declarations=[],references=new Set();
    for(const line of body.trim().split(/\r?\n/)){
      const statement=line.trim();
      const node=/^(node\d+)\["[^"]*"\]$/.exec(statement);
      if(node)declarations.push(node[1]);
      else if(/^node\d+$/.test(statement))references.add(statement);
      else{
        const edge=/^(node\d+)\s+~~~\s+(node\d+)$/.exec(statement);
        if(!edge)return block;
      }
    }
    const missing=[];
    for(let i=1;i<declarations.length;i++){
      const previous=declarations[i-1],next=declarations[i];
      const link=previous+' ~~~ '+next;
      if(references.has(previous)&&references.has(next)&&!links.has(link))missing.push(link);
    }
    const indent=body.match(/^[ \t]*/)[0],newline=body.endsWith('\r\n')?'\r\n':'\n';
    return block+missing.map(link=>indent+link+newline).join('');
  });
}
