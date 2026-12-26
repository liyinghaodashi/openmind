// Keep declarations verbatim, including quoted line breaks and nested blocks.
function readScope(lines,header,root,id,newline,outerScope=false){
  const stack=[{model:root,start:header,slots:[],items:[]}];
  let scope=id===undefined?stack[0]:undefined;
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
      if(child.model.id===id)scope=outerScope?outer:child;
      outer.items.push({node:child.model,end:i,columns:child.columns,raw:lines.slice(child.start,i+1).join(newline).trimStart()});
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
        parent.items.push({node,raw:match[0].trimEnd(),line:i,start:lines[i].search(/\S/)+match.index});
      }
    }
    parent.slots.push(i);
  }
  if(stack.length!==1||!scope||scope.items.length!==scope.model.children.length)return;
  return scope;
}

// Pele clips a span at the end of the current row, even when the declaration is wider.
export function blockCells(group){
  const cells=new Map();
  let x=0,y=0;
  for(const node of group.children){
    const width=Math.min(node.widthInColumns||1,1000,group.columns>0?group.columns-x:Infinity);
    if(node.type!=='space')cells.set(node.id,{x,y,width});
    x+=width;
    if(x===group.columns){x=0;y++}
  }
  return cells;
}

function arrange(scope,{id,anchor,side,type}){
  const columns=scope.model.columns;
  const cells=blockCells(scope.model);
  const nodes=scope.items.filter(item=>item.node.type!=='space').map(({node,raw})=>({
    id:node.id,raw,span:node.widthInColumns||1,group:node.type==='composite',...cells.get(node.id)
  }));
  const moving=nodes.find(n=>n.id===id),target=nodes.find(n=>n.id===anchor);
  if(!moving||!target||moving===target)return;
  const vertical=side==='above'||side==='below';
  const forward=side==='below'||side==='right';
  if(type==='swap'){
    [moving.x,target.x]=[target.x,moving.x];
    [moving.y,target.y]=[target.y,moving.y];
    nodes.sort((a,b)=>a.y-b.y||a.x-b.x);
    for(let i=1;i<nodes.length;i++){
      const prev=nodes[i-1],node=nodes[i];
      if(node.y===prev.y)node.x=Math.max(node.x,prev.x+prev.width);
    }
  }else{
    if(!['above','below','left','right'].includes(side))return;
    moving.x=target.x+(vertical?0:forward?target.width:-moving.width);
    moving.y=target.y+(vertical?(forward?1:-1):0);
    const origin=cells.get(id);
    if(origin.x===moving.x&&origin.y===moving.y)return {unchanged:true};
    // Push only colliding rectangles, starting at the destination.
    if(vertical){
      const pending=[moving];
      for(const current of pending){
        for(const other of nodes){
          if(other===current||other.y!==current.y||other.x>=current.x+current.width||current.x>=other.x+other.width)continue;
          other.y+=forward?1:-1;
          pending.push(other);
        }
      }
    }else{
      const row=nodes.filter(n=>n!==moving&&n.y===target.y&&(forward?n.x>target.x:n.x<target.x));
      if(!forward)row.reverse();
      let edge=forward?moving.x+moving.width:moving.x;
      for(const node of row){
        if(forward?node.x>=edge:node.x+node.width<=edge)break;
        node.x=forward?edge:edge-node.width;
        edge=forward?node.x+node.width:node.x;
      }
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
    const available=width-(node.x-left);
    const clipped=node.span>node.width&&available>node.width;
    const spanPattern=node.group?/^(block:[^\r\n]*?):\d+(?=[ \t]*\r?\n)/:/(.*):\d+$/s;
    rows.push(clipped?node.raw.replace(spanPattern,'$1:'+node.width):node.raw);
    cursor=start+node.width;
  }
  return {width,rows};
}

export function appendBlockChild(lines,header,root,id,newline,node){
  const scope=readScope(lines,header,root,id,newline);
  if(!scope)return false;
  if(scope.model===root){
    const last=scope.slots.at(-1);
    if(last===undefined)return false;
    lines[last]+=newline+lines[scope.slots[0]].match(/^\s*/)[0]+node;
    return true;
  }
  if(scope.end===undefined||scope.model.id!==id)return false;
  const group=scope.model;
  const cells=group.children.reduce((sum,child)=>sum+(child.widthInColumns||1),0);
  if(!group.vertical&&group.columns>0&&cells===group.columns&&scope.columns!==undefined){
    lines[scope.columns]=lines[scope.columns].replace(/columns\s+\d+/,'columns auto');
  }
  const indent=lines[scope.end].match(/^\s*/)[0];
  lines[scope.end]=indent+'  '+node+newline+lines[scope.end];
  return true;
}

function nestBlock(lines,scope,newline,{id,anchor}){
  const from=scope.items.find(item=>item.node.id===id);
  const to=scope.items.find(item=>item.node.id===anchor);
  if(!from||!to||from===to||from.node.type==='composite'||to.node.type==='space'||from.node.type==='space')return null;
  const line=lines[from.line];
  const width=blockCells(scope.model).get(id).width;
  const gap=from===scope.items.at(-1)?'':width===1?'space':'space:'+width;
  const delta=gap.length-from.raw.length;
  lines[from.line]=(line.slice(0,from.start)+gap+line.slice(from.start+from.raw.length)).trimEnd();
  if(to.node.type==='composite'){
    if(!to.node.vertical&&to.node.label&&to.node.columns===1&&to.node.children.length===1&&to.columns!==undefined){
      lines[to.columns]=lines[to.columns].replace(/columns\s+1/,'columns auto');
    }
    const indent=lines[to.end].match(/^\s*/)[0];
    lines[to.end]=indent+'  '+from.raw+newline+lines[to.end];
  }else{
    const target=lines[to.line],indent=target.match(/^\s*/)[0];
    const start=to.start+(to.line===from.line&&to.start>from.start?delta:0);
    const before=target.slice(0,start).trimEnd(),after=target.slice(start+to.raw.length).trimStart();
    const title=to.node.type==='na'?anchor+'["'+anchor+'"]'+to.raw.slice(anchor.length):to.raw;
    const rows=[indent+'block:'+title,indent+'  columns auto',indent+'  '+from.raw,indent+'end'];
    if(before)rows.unshift(before);
    if(after)rows.push(indent+after);
    lines[to.line]=rows.join(newline);
  }
  if(!lines[from.line])lines.splice(from.line,1);
  return true;
}

function orientGroup(lines,scope,newline,parse,{id,value}){
  if(scope.end===undefined||scope.model.id!==id||!['vertical','horizontal'].includes(value))return null;
  const vertical=value==='vertical';
  const marker='%% openmind-vertical '+id;
  const indent=lines[scope.start].match(/^\s*/)[0]+'  ';
  const columns=vertical?'1':'auto';
  if(scope.columns===undefined)lines.splice(scope.start+1,0,indent+'columns '+columns);
  else lines[scope.columns]=lines[scope.columns].replace(/columns\s+(?:auto|\d+)/,'columns '+columns);
  const output=lines.filter((line,i)=>i<=scope.start||i>scope.end||line.trim()!==marker);
  if(vertical)output.splice(scope.start+1,0,indent+marker);
  const next=output.join(newline);
  const group=parse(next).byId.get(id);
  if(group?.columns!==(vertical?1:-1)||Boolean(group.vertical)!==vertical)return null;
  return next;
}

export function layoutBlock(lines,header,newline,model,parse,action){
  const scope=readScope(lines,header,model.root,action.id,newline,['sort','swap'].includes(action.type));
  if(!scope)return null;
  if(action.type==='orientation')return orientGroup(lines,scope,newline,parse,action);
  const indent=lines[scope.slots[0]].match(/^\s*/)[0];
  const slots=new Set(scope.slots);
  let removed,converted;
  if(action.type==='nest'){
    if(!nestBlock(lines,scope,newline,action))return null;
    slots.clear();
    converted=action.anchor;
  }else if(action.type==='ungroup'){
    if(scope.model===model.root)return null;
    const rest=scope.items.filter(({node})=>node.id!==action.id&&node.type!=='space');
    const moved=scope.items.find(({node})=>node.id===action.id);
    const outer=lines[scope.start].match(/^\s*/)[0];
    if(scope.model.label&&!rest.length){
      converted=scope.model.id;
      slots.add(scope.columns);
      lines[scope.start]=lines[scope.start].replace(/^(\s*)block:/,'$1');
      lines[scope.end]=outer+moved.raw;
    }else if(!scope.model.label&&rest.length<=1){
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
    if(layout.unchanged)return lines.join(newline);
    const first=scope.slots[0];
    const declaration='columns '+layout.width;
    if(scope.columns===undefined)layout.rows.unshift(declaration);
    else lines[scope.columns]=lines[scope.columns].replace(/columns\s+(?:auto|\d+)/,declaration);
    lines[first]=layout.rows.map(row=>indent+row).join(newline);
    slots.delete(first);
  }
  if(scope.model.vertical&&(converted===scope.model.id||removed===scope.model.id)){
    slots.add(lines.findIndex(line=>line.trim()==='%% openmind-vertical '+scope.model.id));
  }
  const next=lines.filter((_,i)=>!slots.has(i)).join(newline);
  const result=parse(next);
  if(action.type==='nest'){
    const parent=result.byId.get(action.anchor);
    if(parent?.type!=='composite'||parent.children.at(-1)?.id!==action.id)return null;
  }
  if(JSON.stringify(result.edges)!==JSON.stringify(model.edges))return null;
  for(const [key,node] of model.byId){
    if(node.type==='space'||key===removed)continue;
    const updated=result.byId.get(key);
    if(!updated||node.label!==updated.label||(key!==converted&&node.type!==updated.type))return null;
  }
  return next;
}
