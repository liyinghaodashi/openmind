// Keep declarations verbatim, including quoted line breaks and nested blocks.
function readScope(lines,header,root,id,newline){
  const stack=[{model:root,start:header,slots:[],items:[]}];
  let scope;
  for(let i=header+1;i<lines.length;i++){
    const parent=stack.at(-1);
    const text=lines[i].trim();
    if(!text||/^(?:%%|(?:classDef|class|style)\s)/.test(text))continue;
    if(/^columns\s+(?:auto|\d+)$/.test(text)){
      if(parent.columns!==undefined)return;
      parent.columns=i;
      continue;
    }
    if(text==='end'){
      const child=stack.pop();
      if(!stack.length)return;
      child.end=i;
      const outer=stack.at(-1);
      outer.items.push({node:child.model,raw:lines.slice(child.start,i+1).join(newline).trimStart()});
      for(let j=child.start;j<=i;j++)outer.slots.push(j);
      continue;
    }
    if(/^block(?:$|:)/.test(text)){
      const model=parent.model.children[parent.items.length];
      if(model?.type!=='composite')return;
      stack.push({model,start:i,slots:[],items:[]});
      continue;
    }
    if(/^[\w-]+?\s*(?:[-=.]+\s*"[^"]*"\s*)?<?[-=.]+>?\s*[\w-]+$/.test(text)&&!parent.model.children.some(n=>n.id===text))continue;
    const tokens=/([\w-]+)(?:\["[^"]*"\]|\(\("[^"]*"\)\)|\("[^"]*"\)|\{"[^"]*"\})?(?::(\d+))?(?:\s+|$)/gy;
    while(tokens.lastIndex<text.length){
      const match=tokens.exec(text);
      if(!match)return;
      const space=match[1]==='space';
      const count=space?Number(match[2]||1):1;
      for(let j=0;j<count;j++){
        const node=parent.model.children[parent.items.length];
        if(!node||(space?node.type!=='space':node.id!==match[1]))return;
        if(node.id===id)scope=parent;
        parent.items.push({node,raw:match[0].trimEnd()});
      }
    }
    parent.slots.push(i);
  }
  if(stack.length!==1||!scope||scope.items.length!==scope.model.children.length)return;
  return scope;
}

function arrange(scope,{id,anchor,side}){
  const vertical=side==='above'||side==='below';
  const forward=side==='below'||side==='right';
  const columns=scope.model.columns;
  let x=0,y=0;
  const nodes=[];
  for(const {node,raw} of scope.items){
    const width=node.widthInColumns||1;
    if(node.type!=='space')nodes.push({id:node.id,raw,width,x,y});
    x+=width;
    if(columns>0&&x>=columns){x=0;y++}
  }
  const moving=nodes.find(n=>n.id===id),target=nodes.find(n=>n.id===anchor);
  if(!moving||!target||moving===target||!['above','below','left','right'].includes(side))return;
  moving.x=target.x+(vertical?0:forward?target.width:-moving.width);
  moving.y=target.y+(vertical?(forward?1:-1):0);
  // Push only colliding rectangles, starting at the destination.
  const pending=[moving];
  for(const current of pending){
    for(const other of nodes){
      if(other===current||other.y!==current.y||other.x>=current.x+current.width||current.x>=other.x+other.width)continue;
      if(other===target||other===moving)return;
      if(vertical)other.y+=forward?1:-1;
      else other.x=forward?current.x+current.width:current.x-other.width;
      pending.push(other);
    }
  }
  nodes.sort((a,b)=>a.y-b.y||a.x-b.x);
  const left=Math.min(0,...nodes.map(n=>n.x));
  const width=Math.max(columns,...nodes.map(n=>n.x+n.width))-left;
  const rows=[];
  let cursor=Math.min(0,nodes[0].y)*width;
  for(const node of nodes){
    const start=node.y*width+node.x-left;
    const gap=start-cursor;
    if(gap<0||gap>10000)return;
    if(gap)rows.push(gap===1?'space':'space:'+gap);
    rows.push(node.raw);
    cursor=start+node.width;
  }
  return {width,rows};
}

export function layoutBlock(lines,header,newline,model,parse,action){
  const scope=readScope(lines,header,model.root,action.id,newline);
  if(!scope)return null;
  const indent=lines[scope.slots[0]].match(/^\s*/)[0];
  const slots=new Set(scope.slots);
  let removed;
  if(action.type==='swap'){
    const from=scope.items.findIndex(item=>item.node.id===action.id);
    const to=scope.items.findIndex(item=>item.node.id===action.anchor);
    if(from<0||to<0||from===to)return null;
    const items=scope.items.slice();
    [items[from],items[to]]=[items[to],items[from]];
    lines[scope.slots[0]]=items.map(item=>indent+(item.node.type==='space'?'space':item.raw)).join(newline);
    slots.delete(scope.slots[0]);
  }else if(action.type==='ungroup'){
    if(scope.model===model.root)return null;
    const rest=scope.items.filter(({node})=>node.id!==action.id&&node.type!=='space');
    const moved=scope.items.find(({node})=>node.id===action.id);
    const outer=lines[scope.start].match(/^\s*/)[0];
    if(rest.length<=1){
      if(rest[0]?.node.type==='composite'||model.edges.some(edge=>edge.start===scope.model.id||edge.end===scope.model.id))return null;
      if(lines.some(line=>/^\s*(?:style|class)\s/.test(line)&&line.split(/[^\w-]+/).includes(scope.model.id)))return null;
      removed=scope.model.id;
      slots.add(scope.columns);
      if(!rest.length)slots.add(scope.start);
      else{
        const span=Math.max(rest[0].node.widthInColumns,scope.model.widthInColumns);
        lines[scope.start]=outer+rest[0].raw.replace(/:\d+$/,'')+(span>1?':'+span:'');
      }
      lines[scope.end]=outer+moved.raw;
    }else{
      lines[scope.slots[0]]=scope.items.filter(item=>item!==moved).map(item=>indent+(item.node.type==='space'?'space':item.raw)).join(newline);
      lines[scope.end]+=newline+outer+moved.raw;
      slots.delete(scope.slots[0]);
    }
  }else{
    const layout=arrange(scope,action);
    if(!layout)return null;
    const first=scope.slots[0];
    const declaration='columns '+layout.width;
    if(scope.columns===undefined)layout.rows.unshift(declaration);
    else lines[scope.columns]=lines[scope.columns].replace(/columns\s+(?:auto|\d+)/,declaration);
    lines[first]=layout.rows.map(row=>indent+row).join(newline);
    slots.delete(first);
  }
  const next=lines.filter((_,i)=>!slots.has(i)).join(newline);
  const result=parse(next);
  if(JSON.stringify(result.edges)!==JSON.stringify(model.edges))return null;
  for(const [key,node] of model.byId){
    if(node.type==='space'||key===removed)continue;
    const updated=result.byId.get(key);
    if(!updated||node.type!==updated.type||node.label!==updated.label)return null;
  }
  return next;
}
