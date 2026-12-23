export const treeTemplate='treeView-beta';

export function treeRows(source,model){
  const lines=source.split(/\r?\n/);
  const rows=[];
  function visit(node,parent){
    const row={node,parent,index:rows.length};
    rows.push(row);
    for(const child of node.children)visit(child,row);
    row.end=rows.length;
  }
  for(const node of model.root.children)visit(node);
  let line=lines.length;
  for(let i=rows.length-1;i>=0;i--){
    while(line&&/^\s*(?:%%.*)?$/.test(lines[line-1]))line--;
    const row=rows[i],{name,nodeType,level}=row.node;
    row.line=--line;
    row.color=lines[line-1]?.match(/^\s*%% openmind-tree-color (#[\da-f]{6})\s*$/i)?.[1].toUpperCase();
    const raw=lines[line]??'';
    row.indent=raw.match(/^[ \t]*/)[0];
    const token=name+(nodeType==='directory'?'/':'');
    const body=raw.slice(row.indent.length);
    if(row.indent.length!==level||![token,'"'+token+'"',"'"+token+"'"].some(value=>
      body.startsWith(value)&&/^(?:\s|$)/.test(body.slice(value.length))))return null;
  }
  return rows;
}

function formatEntry({name,nodeType,cssClass,icon,description}){
  if(!name?.trim()||name.endsWith('/')||/[\r\n\u200b]/.test(name+(description??'')))throw Error('请填写单行名称，目录请用类型选择。');
  if(cssClass&&!/^[a-zA-Z_][\w-]*$/.test(cssClass))throw Error('样式类名无效。');
  if(icon&&!/^[\w-]+(?::[\w-]+)?$/.test(icon))throw Error('图标格式应为 file 或 logos:react。');
  let label=name+(nodeType==='directory'?'/':'');
  if(/^(?:["'\x60~]|%%|title\b|accTitle\b|accDescr\b|treeView-beta)|(?:^|\s)(?::::|##|icon\()/.test(label)){
    const quote=label.includes('"')?"'":'"';
    if(label.includes(quote))throw Error('名称含有无法同时使用的引号。');
    label=quote+label+quote;
  }
  return label+(cssClass?' :::'+cssClass:'')+(icon?' icon('+icon+')':'')+(description?' ## '+description:'');
}

export function editTree(source,parse,{index,parentIndex,afterIndex,promoteParent=false,remove,color,...fields}){
  const rows=treeRows(source,parse(source));
  if(!rows)throw Error('请在原文中使用缩进格式编辑目录树。');
  const row=rows[index],parent=rows[parentIndex];
  if((index!=null&&!row)||(parentIndex!=null&&!parent)||(remove&&!row))throw Error('节点已变化，请重新选择。');
  const newline=source.includes('\r\n')?'\r\n':'\n';
  const lines=source.split(newline);
  let selected=index,delta=0;
  if(remove){
    delta=index-row.end;
    for(let i=row.end-1;i>=index;i--){
      const marker=rows[i].color?1:0;
      lines.splice(rows[i].line-marker,1+marker);
    }
    selected=row.parent?.index??Math.min(index,rows.length+delta-1);
  }else if(color!==undefined){
    if(!row||(color!==''&&!/^#[\da-f]{6}$/i.test(color)))throw Error('行颜色无效。');
    fields=row.node;
    const marker=row.color?1:0;
    lines.splice(row.line-marker,marker,...(color?[row.indent+'%% openmind-tree-color '+color]:[]));
  }else if(row){
    if(row.node.children.length&&fields.nodeType!==row.node.nodeType&&fields.nodeType==='file')throw Error('含有子项的目录不能改为文件。');
    fields.icon??=row.node.icon;
    fields.cssClass??=row.node.cssClass;
    lines[row.line]=row.indent+formatEntry(fields);
  }else{
    const after=rows[afterIndex];
    if(afterIndex!=null&&(!after||after.parent!==parent))throw Error('同级节点已变化，请重新选择。');
    if(parent&&parent.node.nodeType!=='directory'){
      if(!promoteParent)throw Error('只能在目录下新增节点。');
      lines[parent.line]=parent.indent+formatEntry({...parent.node,nodeType:'directory'});
    }
    selected=after?.end??parent?.end??rows.length;
    const last=rows[selected-1];
    let indent=after?.indent??rows[0]?.indent??'  ';
    if(parent&&!after){
      const step=parent.indent.slice(parent.parent?.indent.length??0)||'  ';
      indent=parent.node.children.length?rows[parent.index+1].indent:parent.indent+step;
    }
    const at=last?last.line+1:lines.findLastIndex(line=>line.trim())+1;
    lines.splice(at,0,indent+formatEntry(fields));
    delta=1;
  }
  const next=lines.join(newline);
  const checked=treeRows(next,parse(next));
  const saved=checked?.[selected];
  if(!checked||checked.length!==rows.length+delta||(!remove&&(!saved||
    saved.parent?.index!==(row?row.parent:parent)?.index||
    ['name','nodeType','cssClass','icon','description'].some(key=>(saved.node[key]??'')!==(fields[key]??''))))){
    throw Error('无法无损写入该节点，请检查名称和标记。');
  }
  return {next,selected};
}
