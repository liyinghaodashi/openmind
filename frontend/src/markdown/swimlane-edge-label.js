function setEdgeLabel(source,edge,value,parse){
  const encoded=value.replace(/[&"#<>|`]/g,char=>'#'+char.codePointAt(0)+';').replaceAll('\n','<br/>');
  const label=value?'|"'+encoded+'"|':'';
  return editLink(source,edge,parse,(operator)=>operator+label);
}

export function toggleEdgeDirection(source,edge,parse){
  return editLink(source,edge,parse,(operator,link)=>{
    if(!operator.endsWith('>'))return;
    return operator.startsWith('<')?link.slice(1):'<'+link;
  });
}

function editLink(source,edge,parse,replace){
  const lines=source.split('\n');
  const edges=parse(source).edges;
  const index=edges.findIndex(link=>link.id===edge.id&&link.start===edge.start&&link.end===edge.end);
  if(index<0)return;
  let marker='OpenMindEdgeLabel';
  while(source.includes(marker))marker+='_';
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(!line.includes(edge.start)||!line.includes(edge.end)||line.trimStart().startsWith('%%'))continue;
    for(const match of line.matchAll(/(<?(?:[-=]+|-+\.+-+)>|[-=]{2,}[ox]?)(?:[ \t]*\|(?:"[^"]*"|[^|]*)\|)?/g)){
      const prefix=line.slice(0,match.index)+match[1],suffix=line.slice(match.index+match[0].length);
      lines[i]=prefix+'|'+marker+'|'+suffix;
      let probe;
      try{probe=parse(lines.join('\n')).edges}catch{continue}
      if(probe.length!==edges.length||probe[index]?.text!==marker||probe.some((link,j)=>j!==index&&link.text!==edges[j].text))continue;
      const replacement=replace(match[1],match[0]);
      if(replacement===undefined)return;
      lines[i]=line.slice(0,match.index)+replacement+suffix;
      return lines.join('\n');
    }
    lines[i]=line;
  }
}

export function edgeLabelInput(edge,readOnly,onEdit){
  const input=document.createElement('textarea');
  input.className='markdown-edge-label';
  input.setAttribute('data-native-caret','');
  input.placeholder='连线文字';
  input.setAttribute('aria-label','连线文字');
  input.disabled=readOnly;
  input.value=edge.label;
  const fitRows=()=>{input.rows=Math.max(1,input.value.split('\n').length)};
  fitRows();
  input.addEventListener('input',fitRows);
  function commit(){
    const value=input.value.trim()?input.value:'';
    if(input.isConnected&&value!==edge.label)onEdit((source,parse)=>setEdgeLabel(source,edge,value,parse),'此连接使用了复合语法，请在 Mermaid 源码中修改连线文字。');
  }
  input.addEventListener('keydown',event=>{
    event.stopPropagation();
    if(event.isComposing||event.keyCode===229)return;
    if(event.key==='Enter'&&event.shiftKey)return;
    if(event.key==='Enter')commit();
    if(event.key==='Escape'){input.value=edge.label;fitRows()}
    if(event.key==='Enter'||event.key==='Escape'){event.preventDefault();input.blur()}
  });
  input.addEventListener('change',commit);
  input.addEventListener('blur',commit);
  return input;
}
