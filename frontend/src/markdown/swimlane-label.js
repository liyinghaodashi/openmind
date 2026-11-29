export function renameSwimlaneNode(source,id,value,parse){
  const encoded=value.replace(/[&"#<>`]/g,char=>'#'+char.codePointAt(0)+';');
  const definition=id+'["'+encoded+'"]';
  const annotation=id+'@{ label: "'+encoded+'" }';
  const lines=source.split('\n');
  const expected=parse('flowchart LR\n'+definition).nodes.get(id).text;
  for(let i=lines.length-1;i>=0;i--){
    const statement=lines[i].trim();
    const isBox=statement.startsWith(id+'["')&&/^\["[^"]*"\]$/.test(statement.slice(id.length));
    const isAnnotation=statement.startsWith(id+'@{')&&/^@\{ label: "[^"]*" \}$/.test(statement.slice(id.length));
    if(!isBox&&!isAnnotation)continue;
    const candidate=lines.slice();
    candidate[i]=lines[i].replace(statement,()=>isBox?definition:annotation);
    const next=candidate.join('\n');
    if(parse(next).nodes.get(id)?.text===expected)return next;
  }
  return source+(source.endsWith('\n')?'':'\n')+annotation+'\n';
}

export function editSwimlaneLabel(hit,item,save){
  const box=hit.getBBox();
  const field=document.createElementNS(hit.namespaceURI,'foreignObject');
  field.setAttribute('transform',hit.getAttribute('transform')||'');
  for(const key of ['x','y','width','height'])field.setAttribute(key,box[key]);
  const input=document.createElement('input');
  input.className='markdown-node-label-input';
  input.setAttribute('aria-label','节点内容');
  input.value=item.label;
  field.append(input);
  hit.after(field);
  let finished=false;
  function finish(commit){
    if(finished)return;
    finished=true;
    const value=input.value.trim();
    field.remove();
    if(commit&&value&&value!==item.label)save(value);
  }
  for(const type of ['pointerdown','click'])field.addEventListener(type,event=>event.stopPropagation());
  input.addEventListener('keydown',event=>{
    event.stopPropagation();
    if(event.isComposing||event.keyCode===229)return;
    if(event.key==='Enter'||event.key==='Escape'){
      event.preventDefault();
      finish(event.key==='Enter');
    }
  });
  input.addEventListener('blur',()=>finish(true));
  input.focus();
  input.select();
  return ()=>finish(false);
}
