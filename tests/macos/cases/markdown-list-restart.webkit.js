try {
  const first = Array.from({length: 14}, (_, i) => (i + 1) + '. 表' + (i + 1)).join('\n');
  const source = first + '\n\n1. 接收记录\n   - 校验\n\n2. 核对来源\n';
  const documentPath = {session: 'list-restart', path: '列表.md'};
  applySnapshot({...documentPath, version: 1, source, root: {id: 'r', label: '', children: []}}, {resetView: true});
  const checkLists = () => {
    const lists = markdown.editable.querySelectorAll(':scope > ol');
    if (lists.length !== 2 || lists[0].children.length !== 14 ||
        lists[1].start !== 1 || lists[1].children.length !== 2 ||
        !lists[1].firstElementChild.querySelector('ul > li')) {
      throw new Error('Expected lists 1–14 and 1–2 with a nested bullet');
    }
  };
  checkLists();
  markdown.onBeforeInput = () => true;
  const writes = [];
  markdown.onInput = value => writes.push(value);
  markdown.setReadOnly(false);
  markdown.editable.focus();
  const item = markdown.editable.querySelector(':scope > ol:last-child > li:last-child');
  const range = document.createRange();
  range.selectNodeContents(item.querySelector('p') || item);
  range.collapse(false);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
  await new Promise(resolve => {
    window.nativeInputDone = resolve;
    window.webkit.messageHandlers.result.postMessage({inputAction: 'commit', text: '完成'});
  });
  markdown.flush();
  const saved = writes.at(-1);
  if (!saved?.includes('14. 表14\n\n1. 接收记录') || !saved.includes('2. 核对来源完成')) {
    throw new Error('Unexpected saved Markdown: ' + saved);
  }
  markdown.load(saved, {...documentPath, reset: true});
  checkLists();
  window.webkit.messageHandlers.result.postMessage({passed: true, message: 'PASS: ordered list restart on open, edit, save and reload'});
} catch (error) {
  window.webkit.messageHandlers.result.postMessage({passed: false, message: 'FAIL: ' + error.message});
}
