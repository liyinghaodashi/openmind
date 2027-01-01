import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  EditorState,
  GapCursor,
  TextSelection,
  baseKeymap,
  history,
  keymap,
  redo,
  undo,
} from '../src/vendor/prosemirror/prosemirror.js';
import {markdownSchema} from '../src/markdown/pm-schema.js';
import {parseMarkdown, serializeMarkdown} from '../src/markdown/pm-markdown.js';
import {
  buildInputRules,
  buildKeymap,
  createTableNode,
  handleModEnter,
  insertCodeBlockCommand,
  toggleBlockquoteCommand,
  toggleHeadingCommand,
  toggleListCommand,
  toggleMarkSimple,
} from '../src/markdown/pm-commands.js';
import {MarkdownEditor} from '../src/markdown/markdown-editor.js';

function createHarness(source = '') {
  const editor = {
    readOnly: false,
    composing: false,
    headingContinuation: null,
    onBeforeInput: () => true,
    currentSource: () => serializeMarkdown(state.doc),
    getValue: () => serializeMarkdown(state.doc),
  };
  let state = EditorState.create({
    doc: parseMarkdown(source),
    plugins: [
      buildInputRules(),
      keymap(buildKeymap(editor)),
      keymap(baseKeymap),
      history(),
    ],
  });
  const dispatch = tr => { state = state.apply(tr); };
  const kb = buildKeymap(editor);

  return {
    editor,
    get state() { return state; },
    get value() { return serializeMarkdown(state.doc); },
    get docString() { return state.doc.toString(); },
    select(from, to = from) {
      state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
    },
    selectText(needle, offset = 0, length = 0) {
      let found = null;
      state.doc.descendants((node, pos) => {
        if (found !== null) return false;
        if (node.isText) {
          const idx = node.text.indexOf(needle);
          if (idx >= 0) {
            found = pos + idx + offset;
            return false;
          }
        }
        return true;
      });
      if (found === null) throw new Error('Text not found: ' + needle);
      this.select(found, found + length);
    },
    run(cmd) { return cmd(state, dispatch); },
    press(key) {
      const fn = kb[key] || baseKeymap[key];
      if (!fn) throw new Error('Unknown key: ' + key);
      return fn(state, dispatch);
    },
    type(text) {
      const rulesPlugin = state.plugins[0];
      for (const ch of text) {
        const {from, to} = state.selection;
        const viewMock = {get state() { return state; }, dispatch, composing: false};
        if (!rulesPlugin.props.handleTextInput(viewMock, from, to, ch)) {
          dispatch(state.tr.insertText(ch, from, to));
        }
      }
    },
  };
}

function createKeydownHarness(source = '') {
  const writes = [];
  const editable = {
    attributes: new Map(),
    setAttribute(k, v) { this.attributes.set(k, v); },
    removeAttribute(k) { this.attributes.delete(k); },
    getAttribute(k) { return this.attributes.get(k) ?? null; },
    querySelectorAll() { return []; },
    contains() { return true; },
  };
  let viewProps;
  const view = {
    dom: editable,
    state: null,
    setProps(next) { viewProps = {...viewProps, ...next}; },
    updateState(next) { this.state = next; },
    dispatch(tr) { viewProps.dispatchTransaction(tr); },
    focus() {},
  };
  globalThis.window = {getSelection: () => null};
  const md = new MarkdownEditor({
    container: {addEventListener() {}},
    onInput: val => writes.push(val),
    onComposition: () => {},
    onBeforeInput: () => true,
    createView(_c, props) {
      viewProps = props;
      view.state = props.state;
      return view;
    },
  });
  md.load(source, {session: 'bdd', path: 'bdd.md', reset: true});
  md.setReadOnly(false);
  writes.length = 0;

  return {
    md,
    view,
    writes,
    keydown(init) {
      let prevented = false, stopped = false;
      const event = {
        key: '',
        code: '',
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        repeat: false,
        isComposing: false,
        keyCode: 0,
        preventDefault() { prevented = true; },
        stopImmediatePropagation() { stopped = true; },
        ...init,
      };
      const handled = viewProps.handleDOMEvents.keydown(view, event);
      return {handled, prevented, stopped};
    },
  };
}

// --- Verify Gherkin feature files exist and match scenario IDs ---

test('Gherkin 规格文档完整存在并包含全部 6 个模块与 33 个场景编号', () => {
  const files = [
    '../docs/bdd/md/01-lists.feature',
    '../docs/bdd/md/02-headings.feature',
    '../docs/bdd/md/03-inline-formatting.feature',
    '../docs/bdd/md/04-blocks-code-quote-hr.feature',
    '../docs/bdd/md/05-tables.feature',
    '../docs/bdd/md/06-typing-stability-ime-caret.feature',
  ];
  let totalScenarios = 0;
  for (const rel of files) {
    const content = readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
    assert.match(content, /^# language: zh-CN\n功能:/);
    const ids = content.match(/@MD-[A-Z]+-\d+/g) || [];
    assert.ok(ids.length >= 4, rel + ' should define at least 4 scenarios');
    totalScenarios += ids.length;
  }
  assert.equal(totalScenarios, 33);
});

// --- 01-lists.feature ---

test('@MD-LIST-01 有序/无序列表快捷键展开、切换与收起（含中文输入法全角括号与 code）', () => {
  const h = createKeydownHarness('正文\n');
  h.view.updateState(h.view.state.apply(h.view.state.tr.setSelection(TextSelection.create(h.view.state.doc, 3))));
  assert.equal(h.keydown({key: '【', code: 'BracketLeft', metaKey: true}).prevented, true);
  assert.equal(h.md.getValue(), '1. 正文\n');
  assert.equal(h.keydown({key: '】', code: 'BracketRight', metaKey: true}).prevented, true);
  assert.equal(h.md.getValue(), '- 正文\n');
  assert.equal(h.keydown({key: '】', code: 'BracketRight', metaKey: true}).prevented, true);
  assert.equal(h.md.getValue(), '正文\n');
});

test('@MD-LIST-02 非空有序列表回车延续编号，空有序列表回车恢复原状', () => {
  const e = createHarness('');
  e.select(1);
  e.run(toggleListCommand('ordered_list'));
  assert.equal(e.value, '1. \n');
  assert.equal(e.press('Enter'), true);
  assert.equal(e.value, '');
  assert.equal(e.docString, 'doc(paragraph)');

  e.run(toggleListCommand('ordered_list'));
  e.type('第一项');
  e.press('Enter');
  assert.equal(e.value, '1. 第一项\n2. \n');
  e.type('第二项');
  e.press('Enter');
  assert.equal(e.value, '1. 第一项\n2. 第二项\n3. \n');
  e.press('Enter');
  assert.equal(e.value, '1. 第一项\n2. 第二项\n\n');
  assert.equal(e.state.selection.$from.parent.type.name, 'paragraph');
  assert.equal(e.state.doc.childCount, 2);
});

test('@MD-LIST-03 无序列表中间空项按 Enter 拆分为普通空段落且不丢失文字', () => {
  const e = createHarness('- 第一项\n- \n- 第三项\n');
  const secondItemParaPos = e.state.doc.firstChild.firstChild.nodeSize + 3;
  e.select(secondItemParaPos);
  assert.equal(e.press('Enter'), true);
  assert.equal(e.state.doc.childCount, 3);
  assert.equal(e.state.doc.child(1).type.name, 'paragraph');
  assert.match(e.value, /^- 第一项\n\n\n- 第三项\n$/);
});

test('@MD-LIST-04 列表 Tab 缩进、Shift+Tab 反缩进、首项 Tab 不插空格及嵌套 Enter 逐层退出', () => {
  const e = createHarness('1. 父项\n2. 子项\n');
  e.selectText('父项');
  e.press('Tab');
  assert.equal(e.value, '1. 父项\n2. 子项\n', 'First list item Tab must not insert stray spaces');

  e.selectText('子项');
  e.press('Tab');
  assert.equal(e.value, '1. 父项\n   1. 子项\n');
  assert.equal(serializeMarkdown(parseMarkdown(e.value)), '1. 父项\n   1. 子项\n');

  e.selectText('子项', 2);
  e.press('Enter');
  assert.equal(e.value, '1. 父项\n   1. 子项\n   2. \n');
  e.press('Enter');
  assert.equal(e.value, '1. 父项\n   1. 子项\n2. \n');
  e.press('Enter');
  assert.equal(e.value, '1. 父项\n   1. 子项\n\n');
  assert.equal(e.state.doc.lastChild.type.name, 'paragraph');

  // Shift+Tab outdents nested item back to outer list
  const e2 = createHarness('1. 父项\n   1. 子项\n');
  e2.selectText('子项');
  e2.press('Shift-Tab');
  assert.equal(e2.value, '1. 父项\n2. 子项\n');
});

test('@MD-LIST-05 有序列表 1..14 后空行以 1. 重启识别为两个独立有序列表', () => {
  const first = Array.from({length: 14}, (_, i) => `${i + 1}. 表${i + 1}`).join('\n');
  const source = `${first}\n\n1. 接收记录\n   - 校验\n\n2. 核对来源\n`;
  const doc = parseMarkdown(source);
  assert.equal(doc.childCount, 2);
  assert.equal(doc.child(0).type.name, 'ordered_list');
  assert.equal(doc.child(0).childCount, 14);
  assert.equal(doc.child(0).attrs.order, 1);
  assert.equal(doc.child(1).type.name, 'ordered_list');
  assert.equal(doc.child(1).childCount, 2);
  assert.equal(doc.child(1).attrs.order, 1);
  assert.equal(serializeMarkdown(doc), source);
});

test('@MD-LIST-06 空列表项两步退格续行与退出，并支持逐步撤销', () => {
  const e = createHarness('* 第一项\n\n## 后文\n');
  e.selectText('第一项', 3);
  e.press('Enter');
  const afterEnter = e.value;
  e.press('Backspace');
  assert.equal(e.state.doc.firstChild.childCount, 1);
  assert.equal(e.state.doc.firstChild.firstChild.childCount, 2);
  e.press('Backspace');
  assert.equal(e.state.doc.child(1).type.name, 'paragraph');
  e.run(undo);
  assert.equal(e.state.doc.firstChild.firstChild.childCount, 2);
  e.run(undo);
  assert.equal(e.value, afterEnter);
});

test('@MD-LIST-07 任务列表直接输入、多行无序列表转任务、已勾选回车新建未勾选及快捷键转换', () => {
  const e = createHarness('');
  e.select(1);
  e.type('- [x] 已完成任务');
  assert.equal(e.value, '- [x] 已完成任务\n');
  e.press('Enter');
  assert.equal(e.value, '- [x] 已完成任务\n- [ ] \n');
  e.press('Enter');
  assert.equal(e.value, '- [x] 已完成任务\n\n');
  assert.equal(e.state.doc.lastChild.type.name, 'paragraph');

  const multi = createHarness('- 普通1\n- \n');
  multi.select(multi.state.doc.content.size - 3);
  multi.type('[ ] 新增待办');
  assert.equal(multi.value, '- 普通1\n\n- [ ] 新增待办\n');

  const conv = createHarness('- [ ] A\n- [x] B\n');
  conv.selectText('A');
  conv.run(toggleListCommand('ordered_list'));
  assert.equal(conv.value, '1. A\n2. B\n');
});

test('@MD-LIST-08 标题转列表、跨空行选区转列表与列表后空行退格保护', () => {
  const h = createHarness('## 章节\n');
  h.selectText('章节', 1);
  h.run(toggleListCommand('ordered_list'));
  assert.equal(h.value, '1. 章节\n');

  const span = createHarness('第一段\n\n第二段\n');
  span.select(1, span.state.doc.content.size - 1);
  span.run(toggleListCommand('ordered_list'));
  assert.equal(span.value, '1. 第一段\n2. 第二段\n');

  const afterList = createHarness('1. 第一项\n');
  afterList.selectText('第一项', 3);
  afterList.press('Enter');
  afterList.press('Enter');
  assert.equal(afterList.state.doc.childCount, 2);
  afterList.press('Backspace');
  assert.equal(afterList.value, '1. 第一项\n');
  assert.equal(afterList.state.selection.$from.parent.textContent, '第一项');
});

test('@MD-LIST-09 列表内代码块插入、ArrowDown 离开、Enter 续号与再次 Enter 退出', () => {
  const e = createHarness('1. 你好\n2. \n');
  const secondPara = e.state.doc.firstChild.firstChild.nodeSize + 3;
  e.select(secondPara);
  e.run(insertCodeBlockCommand);
  assert.equal(e.state.doc.firstChild.childCount, 1);
  assert.equal(e.state.doc.firstChild.firstChild.child(1).type.name, 'code_block');
  e.press('ArrowDown');
  e.press('Enter');
  assert.equal(e.state.doc.firstChild.childCount, 2);
  e.press('Enter');
  assert.equal(e.state.doc.firstChild.childCount, 1);
  assert.equal(e.state.doc.lastChild.type.name, 'paragraph');
});

// --- 02-headings.feature ---

test('@MD-HEADING-01 快捷键 ⌘1–⌘6（含 Digit 码）与 # 语法切换和取消标题', () => {
  for (let level = 1; level <= 6; level++) {
    const h = createKeydownHarness('正文\n');
    h.view.updateState(h.view.state.apply(h.view.state.tr.setSelection(TextSelection.create(h.view.state.doc, 2))));
    assert.equal(h.keydown({key: '', code: 'Digit' + level, metaKey: true}).prevented, true);
    assert.equal(h.md.getValue(), '#'.repeat(level) + ' 正文\n');
    assert.equal(h.keydown({key: '', code: 'Digit' + level, metaKey: true}).prevented, true);
    assert.equal(h.md.getValue(), '正文\n');
  }
  const e = createHarness('');
  e.select(1);
  e.type('### 三级标题');
  assert.equal(e.value, '### 三级标题\n');
});

test('@MD-HEADING-02 标题与段落切换及 # 语法输入不增删多余空行', () => {
  const e = createHarness('# 大标题\n\n小标题\n\n你好\n');
  e.selectText('小标题', 1);
  e.run(toggleHeadingCommand(2));
  assert.equal(e.value, '# 大标题\n\n## 小标题\n\n你好\n');
  e.run(toggleHeadingCommand(2));
  assert.equal(e.value, '# 大标题\n\n小标题\n\n你好\n');

  const e2 = createHarness('上文\n\n下文\n');
  e2.selectText('下文', 0);
  e2.type('## ');
  assert.equal(e2.value, '上文\n\n## 下文\n');
});

test('@MD-HEADING-03 有序列表项连续转标题并独立单步撤销', () => {
  const e = createHarness('1. 需求设计\n2. 计划实施\n3. 复盘审核\n4. 重复工作\n');
  for (const label of ['需求设计', '计划实施', '复盘审核']) {
    e.selectText(label, label.length);
    e.run(toggleHeadingCommand(2));
  }
  assert.equal(e.value, '## 1. 需求设计\n\n## 2. 计划实施\n\n## 3. 复盘审核\n\n4. 重复工作\n');
  e.run(undo);
  assert.equal(e.value, '## 1. 需求设计\n\n## 2. 计划实施\n\n3. 复盘审核\n4. 重复工作\n');
});

test('@MD-HEADING-04 标题行首/行中/行尾回车与 numbered-heading 守卫', () => {
  const e = createHarness('## 标题\n');
  e.selectText('标题', 0);
  e.press('Enter');
  assert.equal(e.value, '\n## 标题\n');

  const mid = createHarness('## 标题\n');
  mid.selectText('标题', 1);
  mid.press('Enter');
  assert.equal(mid.value, '## 标\n\n题\n');

  const num = createHarness('# 1.你好\n');
  num.selectText('1.你好', 4);
  num.press('Enter');
  assert.equal(num.editor.headingContinuation?.marker, '2.');
});

test('@MD-HEADING-05 输入法组合期间 isComposing 键盘守卫与标题保护插件', () => {
  const h = createKeydownHarness('## 标题\n');
  h.view.updateState(h.view.state.apply(h.view.state.tr.setSelection(TextSelection.create(h.view.state.doc, 1))));
  // Keydown with isComposing=true must NOT convert or split
  const res = h.keydown({key: 'Enter', shiftKey: true, isComposing: true});
  assert.equal(res.handled, true);
  assert.equal(res.prevented, false);
  assert.equal(h.md.getValue(), '## 标题\n');

  // Simulate deleteCompositionText downgrading heading -> paragraph(hard_break) during composition
  h.md.composing = true;
  h.md._composingHeadingLevel = 2;
  const downgrade = h.view.state.tr
    .setBlockType(0, h.view.state.doc.firstChild.nodeSize, markdownSchema.nodes.paragraph)
    .replaceWith(1, h.view.state.doc.firstChild.nodeSize - 1, markdownSchema.nodes.hard_break.create());
  h.view.dispatch(downgrade);
  assert.equal(h.view.state.doc.firstChild.type.name, 'heading');
  assert.equal(h.view.state.doc.firstChild.attrs.level, 2);
  assert.equal(h.view.state.doc.firstChild.content.size, 0);
  h.md.composing = false;
  h.md._composingHeadingLevel = null;
});

// --- 03-inline-formatting.feature ---

test('@MD-INLINE-01..03 实时行内语法、结束后退出格式、下划线保护与单双反引号', () => {
  const e = createHarness('');
  e.select(1);
  e.type('**粗体**平 __粗2__平 *斜体*平 _斜2_平 ***粗斜***平 ~~删除线~~平 `行内码`平 [链接](https://example.com)平');
  assert.equal(
    e.value,
    '**粗体**平 **粗2**平 *斜体*平 *斜2*平 ***粗斜***平 ~~删除线~~平 `行内码`平 [链接](https://example.com)平\n',
  );

  const tech = createHarness('');
  tech.select(1);
  tech.type('字段 user_id_name 与 foo__bar__baz 以及未闭合 ` 符号');
  assert.equal(tech.value, '字段 user_id_name 与 foo__bar__baz 以及未闭合 ` 符号\n');
  assert.equal(serializeMarkdown(parseMarkdown(tech.value)), tech.value);

  const code = createHarness('');
  code.select(1);
  code.type('使用 `foo_bar` 与 ``a ` b`` 及 `` ` `` 正常');
  assert.equal(code.value, '使用 `foo_bar` 与 ``a ` b`` 及 `` ` `` 正常\n');
  assert.equal(serializeMarkdown(parseMarkdown(code.value)), code.value);
});

test('@MD-INLINE-04 快捷键 ⌘B / ⌘I / ⇧⌘X / ⌃` 切换行内格式（含代码块保护）', () => {
  const h = createKeydownHarness('测试文字\n');
  h.view.updateState(h.view.state.apply(h.view.state.tr.setSelection(TextSelection.create(h.view.state.doc, 1, 3))));
  h.keydown({key: 'b', code: 'KeyB', metaKey: true});
  assert.equal(h.md.getValue(), '**测试**文字\n');
  h.keydown({key: 'b', code: 'KeyB', metaKey: true});
  assert.equal(h.md.getValue(), '测试文字\n');
  h.keydown({key: 'i', code: 'KeyI', metaKey: true});
  assert.equal(h.md.getValue(), '*测试*文字\n');
  h.keydown({key: 'i', code: 'KeyI', metaKey: true});
  h.keydown({key: 'x', code: 'KeyX', metaKey: true, shiftKey: true});
  assert.equal(h.md.getValue(), '~~测试~~文字\n');
  h.keydown({key: 'x', code: 'KeyX', metaKey: true, shiftKey: true});
  h.keydown({key: '`', code: 'Backquote', ctrlKey: true});
  assert.equal(h.md.getValue(), '`测试`文字\n');

  const codeH = createKeydownHarness('```js\nconst a = 1;\n```\n');
  codeH.view.updateState(codeH.view.state.apply(codeH.view.state.tr.setSelection(TextSelection.create(codeH.view.state.doc, 1, 6))));
  codeH.keydown({key: 'b', code: 'KeyB', metaKey: true});
  assert.equal(codeH.md.getValue(), '```js\nconst a = 1;\n```\n');
});

// --- 04-blocks-code-quote-hr.feature ---

test('@MD-BLOCK-01..02 代码块围栏、嵌套防逃逸、Tab/Shift-Tab、⌘Enter 退出与空块退格', () => {
  const e = createHarness('');
  e.select(1);
  e.type('```js');
  e.press('Enter');
  e.type('const x = 1;');
  e.press('Enter');
  e.press('Tab');
  e.type('return x;');
  assert.equal(e.value, '```js\nconst x = 1;\n    return x;\n```\n');

  e.selectText('return', 0);
  e.press('Shift-Tab');
  assert.equal(e.value, '```js\nconst x = 1;\nreturn x;\n```\n');

  e.run(handleModEnter);
  e.type('块外正文');
  assert.equal(e.value, '```js\nconst x = 1;\nreturn x;\n```\n\n块外正文\n');

  const emptyCode = createHarness('```\n\n```\n');
  emptyCode.select(1);
  emptyCode.press('Backspace');
  assert.equal(emptyCode.docString, 'doc(paragraph)');
});

test('@MD-BLOCK-04..05 引用块切换、末尾回车退出（含嵌套列表）与分割线单次退格删除', () => {
  const e = createHarness('普通段落\n');
  e.selectText('普通', 0);
  e.run(toggleBlockquoteCommand);
  assert.equal(e.value, '> 普通段落\n');
  e.selectText('普通段落', 4);
  e.press('Enter');
  e.press('Enter');
  assert.equal(e.value, '> 普通段落\n\n');
  assert.equal(e.state.doc.lastChild.type.name, 'paragraph');
  e.press('Backspace');
  assert.equal(e.value, '> 普通段落\n');

  const nested = createHarness('> - 项目\n');
  nested.selectText('项目', 2);
  nested.press('Enter');
  nested.press('Enter');
  assert.equal(nested.state.doc.firstChild.type.name, 'blockquote');
  assert.equal(nested.state.doc.firstChild.lastChild.type.name, 'paragraph');
  nested.press('Enter');
  assert.equal(nested.state.doc.childCount, 2);
  assert.equal(nested.state.doc.lastChild.type.name, 'paragraph');

  const hr = createHarness('上文\n');
  hr.selectText('上文', 2);
  hr.press('Enter');
  hr.type('---');
  hr.press('Enter');
  assert.equal(hr.value, '上文\n\n---\n\n');
  hr.press('Backspace');
  assert.equal(hr.docString, 'doc(paragraph("上文"), paragraph)');
});

// --- 05-tables.feature ---

test('@MD-TABLE-01..03 表格 Tab 末格增行、⌘Enter 插行、Shift+Enter 格内换行、表后退格保护与多行粘贴', () => {
  const e = createHarness('| A | B |\n| :--- | :---: |\n| 1 | 2 |\n');
  e.selectText('2', 1);
  e.press('Tab');
  assert.equal(e.value, '| A | B |\n| :--- | :---: |\n| 1 | 2 |\n|  |  |\n');
  e.type('3');
  e.press('Mod-Enter');
  assert.equal(e.value, '| A | B |\n| :--- | :---: |\n| 1 | 2 |\n| 3 |  |\n|  |  |\n');
  e.type('首');
  e.press('Shift-Enter');
  e.type('次');
  assert.match(e.value, /\| 首<br>次 \|  \|/);
  assert.equal(serializeMarkdown(parseMarkdown(e.value)), e.value);

  // Enter on last row exits below table; Backspace on empty <p> moves back into last cell safely
  e.press('Enter');
  assert.equal(e.state.selection.$from.parent.type.name, 'paragraph');
  e.press('Backspace');
  assert.equal(e.state.selection.$from.parent.type.name, 'table_cell');

  // Multi-line plain text paste inside table cell uses <br>
  const h = createKeydownHarness('| A |\n| --- |\n| X |\n');
  let xPos = null;
  h.view.state.doc.descendants((n, p) => { if (n.isText && n.text === 'X') xPos = p + 1; });
  h.view.updateState(h.view.state.apply(h.view.state.tr.setSelection(TextSelection.create(h.view.state.doc, xPos))));
  h.md.insertPlainText('行1\n行2');
  assert.equal(h.md.getValue(), '| A |\n| --- |\n| X行1<br>行2 |\n');
});

test('表格内部禁止 GapCursor 且单元格边界左右键自然跨格/移出表格', () => {
  const e = createHarness('上文\n\n| 表头1 | 表头2 |\n| --- | --- |\n| 场景描述 | `@DisplayName` |\n\n下文\n');

  // Verify GapCursor is never valid inside table / thead / tbody / tr
  const doc = e.state.doc;
  const tablePos = doc.child(0).nodeSize;
  const tableNode = doc.child(1);
  assert.equal(tableNode.type.name, 'table');
  for (let pos = tablePos + 1; pos < tablePos + tableNode.nodeSize - 1; pos++) {
    const $pos = doc.resolve(pos);
    if (!$pos.parent.isTextblock) {
      assert.equal(GapCursor.valid($pos), false, `table interior pos ${pos} (${$pos.parent.type.name}) must reject GapCursor`);
    }
  }

  // Inside cell middle: ArrowLeft / ArrowRight return false so native caret moves within cell
  e.selectText('场景描述', 2);
  assert.equal(e.press('ArrowRight'), false);
  assert.equal(e.press('ArrowLeft'), false);

  // At cell end: ArrowRight jumps to start of next cell
  e.selectText('场景描述', 4);
  assert.equal(e.press('ArrowRight'), true);
  assert.equal(e.state.selection.$from.parent.textContent, '@DisplayName');
  assert.equal(e.state.selection.$from.parentOffset, 0);

  // At cell start: ArrowLeft jumps back to end of previous cell
  assert.equal(e.press('ArrowLeft'), true);
  assert.equal(e.state.selection.$from.parent.textContent, '场景描述');
  assert.equal(e.state.selection.$from.parentOffset, 4);

  // At first header cell start: ArrowLeft exits to preceding paragraph
  e.selectText('表头1', 0);
  assert.equal(e.press('ArrowLeft'), true);
  assert.equal(e.state.selection.$from.parent.type.name, 'paragraph');
  assert.equal(e.state.selection.$from.parent.textContent, '上文');

  // At last cell end: ArrowRight exits to following paragraph
  e.selectText('@DisplayName', '@DisplayName'.length);
  assert.equal(e.press('ArrowRight'), true);
  assert.equal(e.state.selection.$from.parent.type.name, 'paragraph');
  assert.equal(e.state.selection.$from.parent.textContent, '下文');

  // Standalone table at doc boundaries: ArrowLeft/ArrowRight at edges stay put without dirtying doc
  const solo = createHarness('| A | B |\n| --- | --- |\n| 1 | 2 |\n');
  const before = solo.value;
  solo.selectText('A', 0);
  assert.equal(solo.press('ArrowLeft'), true);
  assert.equal(solo.state.selection.$from.parent.textContent, 'A');
  solo.selectText('2', 1);
  assert.equal(solo.press('ArrowRight'), true);
  assert.equal(solo.state.selection.$from.parent.textContent, '2');
  assert.equal(solo.value, before);
});

// --- 06-typing-stability-ime-caret.feature ---

test('@MD-STABILITY-03..04 连续空行退格、纯换行粘贴与段首四空格保真', () => {
  const e = createHarness('上文\n\n\n\n\n如\n');
  for (let remaining = 4; remaining >= 0; remaining--) {
    e.selectText('如', 0);
    e.press('Backspace');
    assert.equal(e.value, '上文' + '\n'.repeat(remaining) + '如\n');
  }

  const h = createKeydownHarness('上文\n\n如\n');
  let ruPos = null;
  h.view.state.doc.descendants((n, p) => { if (n.isText && n.text === '如') ruPos = p; });
  h.view.updateState(h.view.state.apply(h.view.state.tr.setSelection(TextSelection.create(h.view.state.doc, ruPos))));
  h.md.insertPlainText('\n\n');
  assert.equal(h.md.getValue(), '上文\n\n\n\n如\n');
  h.md.undo();
  assert.equal(h.md.getValue(), '上文\n\n如\n');

  const tab = createHarness('原文\n');
  tab.selectText('原文', 0);
  tab.press('Tab');
  assert.equal(tab.value, '    原文\n');
  assert.equal(serializeMarkdown(parseMarkdown(tab.value)), '    原文\n');
  tab.press('Shift-Tab');
  assert.equal(tab.value, '原文\n');

  // Blockquote toggle preserves surrounding blank lines without jumping
  const bq = createHarness('上文\n\n中间段落\n\n下文\n');
  bq.selectText('中间段落', 1);
  bq.run(toggleBlockquoteCommand);
  assert.equal(bq.value, '上文\n\n> 中间段落\n\n下文\n');
  bq.run(toggleBlockquoteCommand);
  assert.equal(bq.value, '上文\n\n中间段落\n\n下文\n');

  // Multi-blank-line round-trip between non-paragraph blocks
  for (const sample of ['# 标题\n\n\n## 副标题\n', '- 第一项\n\n\n## 副标题\n']) {
    assert.equal(serializeMarkdown(parseMarkdown(sample)), sample);
  }

  // ArrowDown below code block in middle list item must NOT dirty Markdown source
  const listCode = createHarness('1. 第一项\n2. 第二项\n   ```\n   code\n   ```\n3. 后续项目\n');
  listCode.selectText('code', 4);
  listCode.press('ArrowDown');
  assert.equal(listCode.value, '1. 第一项\n2. 第二项\n   ```\n   code\n   ```\n3. 后续项目\n');

  // Shift+Enter in middle or selection of ATX heading must not insert hard_break
  const hShift = createHarness('## 标题\n');
  hShift.selectText('标题', 1);
  hShift.press('Shift-Enter');
  assert.equal(hShift.value, '## 标题\n');
});
