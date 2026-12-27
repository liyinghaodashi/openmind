const palette=[
  ['默认',''],['珊瑚红','--color-flow-red'],['橙色','--color-flow-orange'],
  ['明黄','--color-flow-yellow'],['草绿','--color-flow-green'],['青色','--color-flow-teal'],
  ['天蓝','--color-flow-blue'],['紫色','--color-flow-purple'],['粉色','--color-flow-pink']
];

const sectionAlpha={stroke:'a6',fill:'1a'};

export function setNodeColor(source,id,color,property='stroke'){
  const lines=source.split('\n').filter(line=>{
    const match=/^\s*style\s+(\S+)\s+(stroke|fill):\s*#[\da-f]{6}(?:[\da-f]{2})?\s*;?\s*$/i.exec(line);
    return match?.[1]!==id||match[2].toLowerCase()!==property;
  });
  if(color)lines.splice(lines.at(-1)===''?lines.length-1:lines.length,0,'  style '+id+' '+property+':'+color);
  return lines.join('\n');
}

export function colorControl(item,onEdit,readOnly){
  const group=item.kind==='group';
  const section=document.createElement('section');
  section.className='markdown-flow-color';
  const title=document.createElement('h2');
  title.textContent=group?'分区颜色':'节点边框颜色';
  const row=document.createElement('div');
  row.setAttribute('role','group');
  row.setAttribute('aria-label',title.textContent);
  const theme=getComputedStyle(document.documentElement);
  const buttons=palette.map(([name,token])=>{
    const button=document.createElement('button');
    button.type='button';
    button.disabled=readOnly;
    button.title=name;
    button.setAttribute('aria-label',name);
    const color=token?theme.getPropertyValue(token).trim().toLowerCase():'';
    const stroke=group&&color?color+sectionAlpha.stroke:color;
    const fill=group&&color?color+sectionAlpha.fill:'';
    button.value=stroke;
    if(token)button.style.backgroundColor=stroke;
    const selected=stroke===item.stroke&&(!group||fill===item.fill);
    button.setAttribute('aria-pressed',String(selected));
    button.addEventListener('click',()=>{
      if(selected)return;
      onEdit((source,parse)=>{
        const bordered=setNodeColor(source,item.id,stroke);
        const next=group?setNodeColor(bordered,item.id,fill,'fill'):bordered;
        if(next===source)return source;
        try{
          const before=parse(source),after=parse(next);
          if(group&&!after.subgraphLookup.has(item.id))return;
          // Pele represents a styled subgraph with an extra node under the same ID.
          const count=model=>model.nodes.size-Number(group&&model.nodes.has(item.id));
          if(count(before)!==count(after))return;
          for(const [id,node] of before.nodes){
            if(group&&id===item.id)continue;
            if(node.text!==after.nodes.get(id)?.text)return;
          }
          return next;
        }catch{return}
      },'无法安全修改颜色，请在 Mermaid 原文中调整样式。');
    });
    row.append(button);
    return button;
  });
  row.addEventListener('keydown',event=>{
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    event.preventDefault();
    event.stopPropagation();
    const step=event.key==='ArrowRight'?1:-1;
    buttons[(buttons.indexOf(event.target)+step+buttons.length)%buttons.length].focus();
  });
  section.append(title,row);
  return section;
}
