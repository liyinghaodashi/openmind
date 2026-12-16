try {
  const native = (inputAction, text = '') => new Promise(resolve => {
    window.nativeInputDone = resolve;
    window.webkit.messageHandlers.result.postMessage({inputAction, text});
  });
  applySnapshot({session:'paragraph-enter', version:1, path:'换行.md', source:'',
    root:{id:'r', label:'', children:[]}}, {resetView:true});
  markdown.setReadOnly(false);
  markdown.onBeforeInput = () => true;
  const writes = [];
  markdown.onInput = value => writes.push(value);
  markdown.editable.focus();
  window.getSelection().collapse(markdown.editable, 0);
  await native('commit', '第一行');
  await native('enter');
  await native('commit', '第二行');
  if (writes.at(-1) !== '第一行\n第二行\n' || markdown.editable.querySelector('[data-paragraph-gap]'))
    throw Error(JSON.stringify([writes, markdown.editable.innerHTML]));
  await native('enter');
  await native('enter');
  await native('commit', '下一段');
  if (writes.at(-1) !== '第一行\n第二行\n\n下一段\n') throw Error(JSON.stringify(writes));
  markdown.load('## Raw tarball\n\n正文\n\n## npm Registry\n', {session:'paragraph-enter', path:'换行.md', reset:true});
  const paragraph = markdown.editable.querySelector('p');
  window.getSelection().collapse(paragraph, paragraph.childNodes.length);
  await native('enter');
  markdown.editable.dispatchEvent(new KeyboardEvent('keydown', {key:']', metaKey:true, bubbles:true, cancelable:true}));
  const item = markdown.editable.querySelector('ul > li');
  if (markdown.editable.querySelector('p')?.textContent !== '正文' || !item?.contains(window.getSelection().anchorNode))
    throw Error(markdown.editable.innerHTML);
  await native('commit', '列表项');
  if (!/^## Raw tarball\n\n正文\n\n[*+-] 列表项\n\n## npm Registry\n$/.test(writes.at(-1)))
    throw Error(JSON.stringify(writes));
  window.webkit.messageHandlers.result.postMessage({passed:true, message:'PASS: paragraph Enter'});
} catch (error) {
  window.webkit.messageHandlers.result.postMessage({passed:false, message:String(error)});
}
