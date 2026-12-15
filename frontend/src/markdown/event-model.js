const frame=/^([ \t]*)(?:timeframe|tf)[ \t]+(\d+)[ \t]+(\w+)[ \t]+([\w.]+)(?:[ \t]+\[\[(\w+)\]\])?([ \t]*(?:%%.*)?)$/;
const unsupported='此卡片使用了复杂语法，请在原文中编辑。';

const eventLaneMarker='%% openmind-lanes ui command event';
const previousLaneMarker='%% openmind-lanes command event';
function findEventLaneMarker(lines){
  return lines.find(line=>line===eventLaneMarker||line===previousLaneMarker);
}
export const emptyEventModel='eventmodeling\n'+eventLaneMarker;

export function eventLayout(source,parse){
  const marker=findEventLaneMarker(source.split(/\r?\n/));
  if(!marker)return;
  const model=parse(source);
  const defaults=marker===previousLaneMarker?[
    {index:100,group:'state',label:'命令/读模型'},
    {index:200,group:'stream',label:'事件'}
  ]:[
    {index:0,group:'trigger',label:'UI'},
    {index:100,group:'state',label:'Command'},
    {index:200,group:'stream',label:'Events'}
  ];
  for(const lane of defaults){
    const existing=model.lanes.find(item=>item.index===lane.index);
    if(existing)existing.label=lane.label;
    else model.lanes.push(lane);
  }
  model.lanes.sort((a,b)=>a.index-b.index);
  return model;
}

export function blankEventIds(source){
  const ids=new Set();
  for(const line of source.split(/\r?\n/)){
    const match=frame.exec(line);
    if(match&&match[3]==='event'&&match[4]==='_'+match[2]&&!match[5]&&match[6].trim()==='%% openmind-empty')ids.add(match[2]);
  }
  return ids;
}

export function editEventModel(source,parse,{id,remove,kind,entity,data=''}){
  const model=parse(source);
  const newline=source.includes('\r\n')?'\r\n':'\n';
  const lines=source.split(/\r?\n/);
  const frames=lines.map(line=>frame.exec(line));
  const box=model.boxes.find(item=>item.id===id);
  let index=frames.findIndex(match=>match&&match[2]===id);
  if(id&&(!box||index<0||frames.filter(match=>match?.[2]===id).length!==1))throw Error(unsupported);
  const original=frames[index];
  if(remove){
    if(!box||model.notes.length||model.specifications.length||frames.filter(Boolean).length!==model.boxes.length)throw Error(unsupported);
    lines.splice(index,1);
  }else{
    if(!/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?$/.test(entity))throw Error('名称请使用英文、数字或下划线，不能以数字开头。可用点分隔命名空间。');
    if(!id){
      let n=1;
      const used=new Set(model.boxes.map(item=>Number(item.id)));
      while(used.has(n))n++;
      if(n>999)throw Error('时间帧编号已用完。');
      id=String(n).padStart(2,'0');
    }
    let ref=original?.[5];
    data=data.trim();
    if(data!==(box?.data??'').trim()){
      if(/[{}]/.test(data))throw Error('请直接填写字段，每行一项，无需大括号。');
      const block=key=>['data '+key+' {',...data.split('\n').map(line=>'  '+line),'}'];
      if(!data)ref=undefined;
      else if(ref&&source.split('[['+ref+']]').length===2){
        const start=lines.findIndex(line=>line.trim().replace(/\s+/g,' ')==='data '+ref+' {');
        const end=lines.findIndex((line,i)=>i>start&&line.trim()==='}');
        if(start<0||end<0||lines.slice(start+1,end).some(line=>/[{}]|^\s*%%/.test(line)))throw Error(unsupported);
        const replacement=block(ref);
        lines.splice(start,end-start+1,...replacement);
        if(end<index)index+=replacement.length-(end-start+1);
      }else{
        const base='Frame'+id+'Data';
        ref=base;
        for(let n=2;source.includes(ref);n++)ref=base+n;
        if(lines.at(-1)!=='')lines.push('');
        lines.push(...block(ref),'');
      }
    }
    const suffix=blankEventIds(source).has(id)?'':original?.[6]??'';
    const line=(original?.[1]??'')+'timeframe '+id+' '+kind+' '+entity+(ref?' [['+ref+']]':'')+suffix;
    if(box)lines[index]=line;
    else{
      const last=model.boxes.at(-1);
      const header=findEventLaneMarker(lines)??'eventmodeling';
      const after=last?frames.findIndex(match=>match?.[2]===last.id):lines.findIndex(line=>line.trim()===header);
      if(after<0)throw Error(unsupported);
      lines.splice(after+1,0,line);
    }
  }
  const next=lines.join(newline);
  const result=parse(next);
  const byId=new Map(result.boxes.map(item=>[item.id,item]));
  const changed=byId.get(id);
  if(remove?changed:(!changed||changed.kind!==kind||changed.entity!==entity||(changed.data??'').trim()!==data))throw Error('请检查卡片名称和数据格式。');
  for(const item of model.boxes){
    if(item.id===id)continue;
    const other=byId.get(item.id);
    if(!other||other.data!==item.data||other.entity!==item.entity||other.kind!==item.kind)throw Error(unsupported);
  }
  return next;
}
