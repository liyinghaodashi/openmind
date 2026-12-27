const palette=[
  ['默认',''],['珊瑚红','--color-flow-red'],['橙色','--color-flow-orange'],
  ['明黄','--color-flow-yellow'],['草绿','--color-flow-green'],['青色','--color-flow-teal'],
  ['天蓝','--color-flow-blue'],['紫色','--color-flow-purple'],['粉色','--color-flow-pink']
];

function borderNodeId(line){
  return /^\s*style\s+(\S+)\s+stroke:\s*#[\da-f]{6}\s*;?\s*$/i.exec(line)?.[1];
}

export function setNodeColor(source,id,color){
  const lines=source.split('\n').filter(line=>borderNodeId(line)!==id);
  if(color)lines.splice(lines.at(-1)===''?lines.length-1:lines.length,0,'  style '+id+' stroke:'+color);
  return lines.join('\n');
}

export function colorControl(item,onEdit,readOnly){
  const section=document.createElement('section');
  section.className='markdown-flow-color';
  const title=document.createElement('h2');
  title.textContent='节点边框颜色';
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
    button.value=token?theme.getPropertyValue(token).trim().toLowerCase():'';
    if(token)button.style.backgroundColor=button.value;
    button.setAttribute('aria-pressed',String(button.value===item.stroke));
    button.addEventListener('click',()=>{
      if(button.value===item.stroke)return;
      onEdit((source,parse)=>{
        const next=setNodeColor(source,item.id,button.value);
        if(next===source)return source;
        try{
          const before=parse(source),after=parse(next);
          if(before.nodes.size!==after.nodes.size)return;
          for(const [id,node] of before.nodes){
            if(node.text!==after.nodes.get(id)?.text)return;
          }
          return next;
        }catch{return}
      },'无法安全修改边框颜色，请在 Mermaid 原文中调整节点样式。');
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
