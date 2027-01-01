// Comprehensive Typora-style MD mode E2E verification mapped to docs/bdd/md/*.feature
try {
  let checks = 0;
  const assert = (passed, message) => { checks++; if (!passed) throw new Error(message); };
  const tick = () => new Promise(resolve => queueMicrotask(resolve));
  const native = (inputAction, text = '') => new Promise(resolve => {
    window.nativeInputDone = resolve;
    window.webkit.messageHandlers.result.postMessage({inputAction, text});
  });
  const key = (k, options = {}, target = markdown.editable) => {
    const ev = new KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true, ...options});
    target.dispatchEvent(ev);
    return ev;
  };
  const selectEnd = el => {
    markdown.editable.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  };

  const writes = [];
  applySnapshot({session: 'typora-bdd', version: 1, path: 'typora.md', source: '', root: {id: 'r', children: []}}, {resetView: true});
  markdown.onBeforeInput = () => true;
  markdown.onInput = v => writes.push(v);
  markdown.setReadOnly(false);

  // @MD-LIST-01 & @MD-LIST-02: Chinese IME brackets, non-empty Enter continues, empty Enter restores original
  markdown.load('', {session: 'typora-bdd', path: 'typora.md', reset: true});
  markdown.editable.focus();
  key('【', {code: 'BracketLeft', metaKey: true}); await tick();
  assert(markdown.currentSource() === '1. \n' && !!markdown.editable.querySelector('ol > li'), '@MD-LIST-01: Cmd+【 must open ordered list');
  await native('enter'); await tick();
  assert(markdown.currentSource() === '' && !markdown.editable.querySelector('ol'), '@MD-LIST-02: Enter on empty ordered list must restore plain paragraph: ' + JSON.stringify(markdown.currentSource()));

  key('[', {code: 'BracketLeft', metaKey: true}); await tick();
  await native('commit', '第一项'); await tick();
  await native('enter'); await tick();
  assert(markdown.editable.querySelectorAll('ol > li').length === 2, '@MD-LIST-02: Enter on non-empty ordered list must continue numbering');
  await native('commit', '第二项'); await tick();
  await native('enter'); await tick();
  assert(markdown.editable.querySelectorAll('ol > li').length === 3, '@MD-LIST-02: Enter on 2nd item must create 3rd item');
  await native('enter'); await tick();
  assert(markdown.editable.querySelectorAll('ol > li').length === 2 && markdown.editable.lastElementChild.tagName === 'P', '@MD-LIST-02: Enter on empty 3rd item must exit ordered list');
  assert(markdown.currentSource() === '1. 第一项\n2. 第二项\n\n', '@MD-LIST-02: Exited source mismatch: ' + JSON.stringify(markdown.currentSource()));

  // Backspace on empty paragraph below list returns to end of item 2 without creating item 3
  await native('backspace'); await tick();
  assert(markdown.editable.querySelectorAll('ol > li').length === 2 && markdown.currentSource() === '1. 第一项\n2. 第二项\n', '@MD-LIST-08: Backspace below list must return to last item without spawning item 3');

  // @MD-LIST-04: Tab indent, nested Enter outdent -> exit
  selectEnd(markdown.editable.querySelector('ol > li:last-child p'));
  key('Tab', {code: 'Tab'}); await tick();
  assert(markdown.currentSource() === '1. 第一项\n   1. 第二项\n', '@MD-LIST-04: Tab must nest list item');
  await native('enter'); await tick();
  assert(markdown.currentSource() === '1. 第一项\n   1. 第二项\n   2. \n', '@MD-LIST-04: Enter inside nested list must continue nested list');
  await native('enter'); await tick();
  assert(markdown.currentSource() === '1. 第一项\n   1. 第二项\n2. \n', '@MD-LIST-04: Enter on empty nested item must outdent 1 level');
  await native('enter'); await tick();
  assert(markdown.currentSource() === '1. 第一项\n   1. 第二项\n\n', '@MD-LIST-04: Second Enter must exit outer list');

  // @MD-LIST-07: Checked task Enter creates unchecked task; empty task Enter exits
  markdown.load('- [x] 已完成\n', {session: 'typora-bdd', path: 'typora.md', reset: true});
  selectEnd(markdown.editable.querySelector('li.pm-task-item p'));
  await native('enter'); await tick();
  assert(markdown.currentSource() === '- [x] 已完成\n- [ ] \n', '@MD-LIST-07: Enter on checked task must create unchecked task');
  await native('enter'); await tick();
  assert(markdown.currentSource() === '- [x] 已完成\n\n', '@MD-LIST-07: Enter on empty task must exit task list');

  // @MD-HEADING-02 & @MD-HEADING-05: Heading spacing invariance + middle heading IME stability
  markdown.load('# 大标题\n\n小标题\n\n你好\n', {session: 'typora-bdd', path: 'typora.md', reset: true});
  const gapOf = () => {
    const ps = [...markdown.editable.querySelectorAll('p')].filter(p => p.textContent.trim());
    return ps[1].getBoundingClientRect().top - ps[0].getBoundingClientRect().bottom;
  };
  const gapBefore = gapOf();
  selectEnd(markdown.editable.querySelector('p'));
  key('2', {code: 'Digit2', metaKey: true}); await tick();
  assert(markdown.currentSource() === '# 大标题\n\n## 小标题\n\n你好\n', '@MD-HEADING-02: p->h2 must keep single blank line');
  key('2', {code: 'Digit2', metaKey: true}); await tick();
  assert(markdown.currentSource() === '# 大标题\n\n小标题\n\n你好\n', '@MD-HEADING-02: h2->p must restore exact single blank line');
  assert(Math.abs(gapOf() - gapBefore) < 1, '@MD-HEADING-02: visual spacing must not jump');

  // Native WebKit Chinese IME inside middle empty heading must NOT downgrade or inject <br>
  markdown.load('上一段\n\n\n## 后一节\n', {session: 'typora-bdd', path: 'typora.md', reset: true});
  selectEnd(markdown.editable.children[1]);
  key('1', {code: 'Digit1', metaKey: true}); await tick();
  writes.length = 0;
  await native('mark', 'ce');
  await native('mark', "ce'shi");
  assert(writes.length === 0, '@MD-HEADING-05: uncommitted IME must not save');
  await native('commit', '测试'); await tick();
  assert(markdown.currentSource() === '上一段\n\n# 测试\n\n## 后一节\n', '@MD-HEADING-05: IME commit in middle heading must preserve clean H1: ' + JSON.stringify(markdown.currentSource()));

  // @MD-BLOCK-02 & @MD-BLOCK-04 & @MD-BLOCK-05: Code block Mod-Enter, Blockquote Enter exit, HR Backspace
  markdown.load('```js\n    const a = 1;\n```\n', {session: 'typora-bdd', path: 'typora.md', reset: true});
  selectEnd(markdown.editable.querySelector('pre code'));
  key('Tab', {code: 'Tab', shiftKey: true}); await tick();
  assert(markdown.currentSource() === '```js\nconst a = 1;\n```\n', '@MD-BLOCK-02: Shift+Tab in code block must outdent');
  key('Enter', {code: 'Enter', metaKey: true}); await tick();
  await native('commit', '外部正文'); await tick();
  assert(markdown.currentSource() === '```js\nconst a = 1;\n```\n\n外部正文\n', '@MD-BLOCK-02: Cmd+Enter must exit code block cleanly: ' + JSON.stringify({source: markdown.currentSource(), html: markdown.editable.innerHTML, composing: markdown.composing}));

  markdown.load('> 引用内容\n', {session: 'typora-bdd', path: 'typora.md', reset: true});
  selectEnd(markdown.editable.querySelector('blockquote p'));
  await native('enter'); await tick();
  await native('enter'); await tick();
  assert(markdown.currentSource() === '> 引用内容\n\n' && markdown.editable.lastElementChild.tagName === 'P', '@MD-BLOCK-04: Double Enter must exit blockquote');

  // @MD-TABLE-02 & @MD-TABLE-04: Table Tab last-cell new row & column width resize without freeze
  markdown.load('前文\n\n| A | B |\n| :--- | :---: |\n| 1 | 2 |\n\n后文\n', {session: 'typora-bdd', path: 'typora.md', reset: true});
  const cells = markdown.editable.querySelectorAll('td');
  selectEnd(cells[cells.length - 1]);
  key('Tab', {code: 'Tab'}); await tick();
  assert(markdown.editable.querySelectorAll('tbody tr').length === 2, '@MD-TABLE-02: Tab on last table cell must append a row');
  const tbl = markdown.editable.querySelector('table');
  const w0Before = tbl.rows[0].cells[0].getBoundingClientRect().width;
  tableActions.adjustColumns(tbl, 0, tableActions.widths(tbl), 10);
  await tick();
  assert(tbl.rows[0].cells[0].getBoundingClientRect().width > w0Before + 20, '@MD-TABLE-04: Adjusting column widths must update layout without freezing');

  // @MD-STABILITY-01: Long document typing height & scroll stability (no jump!)
  const longDoc = [
    ...Array.from({length: 10}, (_, i) => '## 章节 ' + (i + 1) + '\n\n段落 ' + i + '\n'),
    '## 模块间解耦\n\n两种方式\n你好\n阿达\n',
  ].join('\n');
  markdown.load(longDoc, {session: 'typora-bdd', path: 'typora.md', reset: true});
  const body = markdown.editable;
  body.scrollTop = body.scrollHeight;
  const lastP = body.lastElementChild;
  selectEnd(lastP);
  const hEmptyBefore = lastP.getBoundingClientRect().height;
  await native('enter'); await tick();
  const scrollAfterEnter = body.scrollTop;
  const newP = body.lastElementChild;
  const hNewEmpty = newP.getBoundingClientRect().height;
  assert(Math.abs(hNewEmpty - hEmptyBefore) < 0.5, '@MD-STABILITY-01: Empty paragraph height must match text paragraph height');
  await native('mark', 'shu'); await tick();
  assert(body.scrollTop === scrollAfterEnter && Math.abs(newP.getBoundingClientRect().height - hNewEmpty) < 0.5, '@MD-STABILITY-01: IME marking must not jump scroll or line height');
  await native('commit', '输入'); await tick();
  assert(body.scrollTop === scrollAfterEnter && Math.abs(newP.getBoundingClientRect().height - hNewEmpty) < 0.5, '@MD-STABILITY-01: IME commit must not jump scroll or line height');

  window.webkit.messageHandlers.result.postMessage({passed: true, message: 'PASS: ' + checks + ' native WebKit Typora BDD checks'});
} catch (error) {
  window.webkit.messageHandlers.result.postMessage({passed: false, message: 'FAIL: ' + error.message + '\n' + error.stack});
}
