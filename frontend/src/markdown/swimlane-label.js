function encodeLabel(value){
  return value.replace(/[&"#<>`]/g,char=>'#'+char.codePointAt(0)+';');
}

export function renameSwimlane(source,id,value,parse){
  const group=parse(source).subgraphLookup.get(id);
  if(!group)return;
  const lines=source.split('\n');
  const definition=id+'["'+encodeLabel(value)+'"]';
  const expected=parse('swimlane-beta TB\nsubgraph '+definition+'\nend').subgraphLookup.get(id)?.title;
  const matches=[];
  for(const [index,line] of lines.entries()){
    const declaration=/^(\s*subgraph[ \t]+)([^\s[;]+)(?:[ \t]*\[(?:"[^"]*"|[^\]]*)\])?([ \t]*;?[ \t]*(?:%%.*)?\r?)$/.exec(line);
    if(declaration?.[2]===id)matches.push([index,declaration[1]+definition+declaration[3]]);
  }
  if(matches.length!==1)return;
  const [index,replacement]=matches[0];
  lines[index]=replacement;
  const next=lines.join('\n');
  if(parse(next).subgraphLookup.get(id)?.title===expected)return next;
}

export function renameSwimlaneNode(source,id,value,parse){
  const encoded=encodeLabel(value).replaceAll('\n','<br/>');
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

export function editSwimlaneLabel(hit,item,save,direction){
  const field=document.createElementNS(hit.namespaceURI,'foreignObject');
  const box=hit.getBBox();
  // A horizontal lane keeps its title in a left strip, so the field turns with it.
  const rotated=item.kind==='lane'&&(direction==='LR'||direction==='RL');
  const frame=rotated
    ?{x:box.x+(box.width-box.height)/2,y:box.y+(box.height-box.width)/2,width:box.height,height:box.width}
    :{x:box.x,y:box.y,width:box.width,height:box.height};
  for(const key of ['x','y','width','height'])field.setAttribute(key,frame[key]);
  field.setAttribute('transform',[hit.getAttribute('transform'),
    rotated?'rotate(-90 '+[box.x+box.width/2,box.y+box.height/2].join(' ')+')':''].filter(Boolean).join(' '));
  let resize;
  const multiline=item.kind==='node';
  const input=document.createElement(multiline?'textarea':'input');
  input.className='markdown-node-label-input';
  input.setAttribute('aria-label',item.kind==='lane'?'泳道名称':'节点内容');
  if(multiline)input.setAttribute('data-native-caret','');
  input.value=item.label;
  if(multiline){
    const wrap=document.createElement('div');
    wrap.className='markdown-node-label-wrap';
    wrap.style.minHeight=box.height+'px';
    input.rows=1;
    const measure=document.createElement('span');
    measure.setAttribute('aria-hidden','true');
    function mirrorText(){measure.textContent=input.value+'\u200b'}
    mirrorText();
    input.addEventListener('input',mirrorText);
    resize=new ResizeObserver(([entry])=>{
      const height=entry.borderBoxSize[0].blockSize;
      field.setAttribute('height',height);
      field.setAttribute('y',box.y+(box.height-height)/2);
    });
    resize.observe(wrap);
    wrap.addEventListener('pointerdown',event=>{
      if(event.target===wrap){event.preventDefault();input.focus()}
    });
    wrap.append(measure,input);
    field.append(wrap);
  }else field.append(input);
  hit.after(field);
  let finished=false;
  function finish(commit){
    if(finished)return;
    finished=true;
    const value=multiline?input.value:input.value.trim();
    resize?.disconnect();
    field.remove();
    if(commit&&value.trim()&&value!==item.label)save(value);
  }
  for(const type of ['pointerdown','click'])field.addEventListener(type,event=>event.stopPropagation());
  input.addEventListener('keydown',event=>{
    event.stopPropagation();
    if(event.isComposing||event.keyCode===229)return;
    if(multiline&&event.shiftKey&&event.key==='Enter')return;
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
