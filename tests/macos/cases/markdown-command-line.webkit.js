try {
  const doc={session:'command-line',path:'行定位.md'};
  applySnapshot({...doc,version:1,source:'',root:{id:'r',label:'',children:[]}},{resetView:true});
  const root=markdown.editable,selection=window.getSelection(),writes=[];
  markdown.onBeforeInput=()=>true;
  markdown.onInput=value=>writes.push(value);
  markdown.setReadOnly(false);
  const check=(ok,label)=>{if(!ok)throw Error(label+JSON.stringify([root.innerHTML,markdown.currentSource(),selection.anchorNode?.nodeName,selection.anchorOffset,writes]))};
  const load=(source)=>{
    markdown.load(source,{...doc,reset:true});
    root.focus();
    writes.length=0;
    return root.querySelector('p');
  };
  const key=async key=>{
    root.dispatchEvent(new KeyboardEvent('keydown',{key,metaKey:true,bubbles:true,cancelable:true}));
    await new Promise(resolve=>setTimeout(resolve,100));
  };
  load('1. 需求设计\n2. 计划实施\n3. 复盘审核\n4. 重复工作\n');
  for(const title of ['需求设计','计划实施','复盘审核']){
    const item=root.querySelector('ol > li');
    selection.collapse(item,item.childNodes.length);
    await key('2');
    const heading=root.querySelector('h2:last-of-type');
    check(heading?.textContent.includes(title)&&heading.contains(selection.anchorNode),'list heading '+title);
  }
  check(markdown.currentSource()==='## 1. 需求设计\n\n## 2. 计划实施\n\n## 3. 复盘审核\n\n4. 重复工作\n'&&writes.length===3,'numbered headings');
  await key('z');
  check(markdown.currentSource()==='## 1. 需求设计\n\n## 2. 计划实施\n\n3. 复盘审核\n4. 重复工作\n','undo list heading');
  const ordered='1. 前文\n2. 中间**内容**\n3. 后文\n';
  load(ordered);
  selection.collapse(root.querySelector('li:nth-child(2) p').firstChild,1);
  await key('3');
  check(markdown.currentSource()==='1. 前文\n\n### 2. 中间**内容**\n\n3. 后文\n','split list');
  document.execCommand('insertText',false,'字');
  await new Promise(resolve=>setTimeout(resolve,60));
  check(markdown.currentSource().includes('中字间'),'list heading offset');
  load('1. 前文\n2. 后文\n');
  selection.collapse(root.querySelector('li:last-child p').firstChild,2);
  await key('2');
  check(markdown.currentSource()==='1. 前文\n\n## 2. 后文\n'&&root.querySelector('h2')?.contains(selection.anchorNode),'last item');
  const source='通常，使用 npm run build\n压缩包就是一种 Raw tarball 制品。\nnpm Registry\n';
  load(source);
  const p=root.lastElementChild;
  selection.collapse(p,p.childNodes.length);
  await key('2');
  check(markdown.currentSource()===source.replace('npm Registry','\n## npm Registry'),'last line');
  check(root.querySelector('h2')?.contains(selection.anchorNode),'heading caret');
  check(writes.length===1,'single save');
  await key('z');
  check(markdown.currentSource()===source,'undo');
  for(const [shortcut,selector] of [['1','h1'],['3','h3'],['4','h4'],['5','h5'],['[','ol > li'],[']','ul > li']]){
    for(const index of [0,1,2]){
      const lines=['第一行','第二行','第三行'];
      load(lines.join('\n')+'\n');
      selection.collapse(root.children[index].firstChild,1);
      await key(shortcut);
      const target=root.querySelector(selector);
      check(target?.textContent.replace(/^#+ /,'')===lines[index]&&target.contains(selection.anchorNode),shortcut+' line '+index);
      check([...root.children].map(el=>el.textContent.replace(/^#+ /,'')).join('\n')===lines.join('\n'),'neighbors');
      check(writes.length===1,'writes');
      await key('z');
      check(markdown.currentSource()===lines.join('\n')+'\n','undo '+shortcut);
    }
  }
  const native=(inputAction,text='')=>new Promise(resolve=>{
    window.nativeInputDone=resolve;
    window.webkit.messageHandlers.result.postMessage({inputAction,text});
  });
  for(const [shortcut,selector] of [['2','h2'],['[','ol li'],[']','ul li']]){
    const first=load('前文\n\n## 后文\n');
    selection.collapse(first,first.childNodes.length);
    await native('enter');
    await key(shortcut);
    await native('commit','新行');
    check(root.firstElementChild.textContent==='前文'&&root.querySelector(selector)?.textContent.includes('新行')&&root.lastElementChild.textContent.includes('后文'),'new line '+shortcut);
  }
  load('前文\n中间\n后文\n');
  selection.collapse(root.children[1].firstChild,1);
  await key('2');
  document.execCommand('insertText',false,'字');
  await new Promise(resolve=>setTimeout(resolve,60));
  check(markdown.currentSource()==='前文\n\n## 中字间\n\n后文\n','caret offset');
  load('前文\n代码\n后文\n');
  selection.setBaseAndExtent(root.children[1].firstChild,0,root.children[1].firstChild,2);
  await key('k');
  check(root.querySelector('pre code')?.textContent.trim()==='代码'&&root.firstElementChild.textContent==='前文'&&root.lastElementChild.textContent==='后文','code line');
  load('前**粗体**\n中间**内容**\n后文\n');
  selection.collapse(root.querySelectorAll('strong')[1].firstChild,1);
  await key('2');
  check(markdown.currentSource()==='前**粗体**\n\n## 中间**内容**\n\n后文\n','inline formatting');
  const gapBlock=load('前文\n\n后文\n');
  selection.collapse(gapBlock.nextElementSibling,0);
  await key('2');
  check(root.querySelector('h2')?.contains(selection.anchorNode),'blank heading');
  document.execCommand('insertText',false,'标题');
  await new Promise(resolve=>setTimeout(resolve,60));
  check(markdown.currentSource()==='前文\n\n## 标题\n\n后文\n','blank input');
  const selected=load('第一段\n\n第二段\n');
  selection.setBaseAndExtent(selected,0,root.lastElementChild,root.lastElementChild.childNodes.length);
  await key('[');
  check(root.querySelectorAll('ol > li').length===2,'selected paragraphs');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: block command line targeting'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:String(error)})}
