try {
  const settle = () => new Promise(resolve => setTimeout(resolve, 100));
  const native = (inputAction, text) => new Promise(resolve => {
    window.nativeInputDone = resolve;
    window.webkit.messageHandlers.result.postMessage({inputAction, text});
  });
  const source = "## 特殊设备\n\n### ONH\n\n特殊原因：ONH位置在\n";
  applySnapshot({session:'paragraph-ime', version:1, path:'光标.md', source,
    root:{id:'r', label:'', children:[]}}, {resetView:true});
  markdown.setReadOnly(false);
  markdown.onBeforeInput = () => true;
  const writes = [];
  markdown.onInput = value => writes.push(value);
  markdown.editable.focus();
  const paragraph = markdown.editable.querySelector('p');
  const text = paragraph.firstChild;
  window.getSelection().collapse(text, text.length);
  await settle();
  const caret = document.querySelector('.global-caret');
  const before = caret.getBoundingClientRect();
  if (caret.hidden || !before.height) throw Error('Missing baseline caret');
  for (const marked of ['n', "ni'aho"]) {
    await native('mark', marked);
    await settle();
    const after = caret.getBoundingClientRect();
    const selection = window.getSelection().getRangeAt(0).getBoundingClientRect();
    if (getComputedStyle(paragraph).caretColor !== 'rgba(0, 0, 0, 0)') throw Error('Native caret still visible');
    if (caret.hidden || Math.abs(after.height - before.height) > 2 ||
        Math.abs(after.left - selection.left) > 2 || Math.abs(after.bottom - before.bottom) > 2)
      throw Error('Paragraph caret changed during composition: ' + JSON.stringify({before, after, selection}));
    if (writes.length) throw Error('Saved uncommitted text');
  }
  await native('commit', '你好');
  await settle();
  if (writes.length !== 1 || markdown.currentSource() !== source.trimEnd() + '你好\n')
    throw Error('Incorrect committed text or save count');
  window.webkit.messageHandlers.result.postMessage({passed:true, message:'PASS: paragraph IME caret and commit'});
} catch (error) {
  window.webkit.messageHandlers.result.postMessage({passed:false, message:String(error)});
}
