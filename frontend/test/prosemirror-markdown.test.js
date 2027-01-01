import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EditorState,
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
  insertCodeBlockCommand,
  toggleHeadingCommand,
  toggleListCommand,
} from '../src/markdown/pm-commands.js';

function createEditorState(source, {onBeforeInput = () => true, readOnly = false} = {}) {
  const editor = {
    readOnly,
    composing: false,
    headingContinuation: null,
    onBeforeInput,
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
  const keyBindings = buildKeymap(editor);
  return {
    editor,
    get state() { return state; },
    get value() { return serializeMarkdown(state.doc); },
    setSelection(from, to = from) {
      state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
    },
    run(cmd) {
      return cmd(state, dispatch);
    },
    press(key) {
      const fn = keyBindings[key] || baseKeymap[key];
      if (!fn) throw new Error('Unknown key: ' + key);
      return fn(state, dispatch);
    },
    typeText(text) {
      // Simulate inputRules + text insertion character by character
      const rulesPlugin = state.plugins[0];
      for (const ch of text) {
        const {from, to} = state.selection;
        let handled = false;
        const viewMock = {
          get state() { return state; },
          dispatch,
          composing: false,
        };
        if (rulesPlugin.props.handleTextInput) {
          handled = rulesPlugin.props.handleTextInput(viewMock, from, to, ch);
        }
        if (!handled) {
          dispatch(state.tr.insertText(ch, from, to));
        }
      }
    },
  };
}

function posOfText(doc, needle, offset = 0) {
  let found = null;
  doc.descendants((node, pos) => {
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
  return found;
}

test('空行与单换行：精确解析、序列化、逐行退格与撤销', () => {
  // Single newline between lines
  assert.equal(serializeMarkdown(parseMarkdown('第一行\n第二行\n')), '第一行\n第二行\n');
  // Blank line between paragraphs
  assert.equal(serializeMarkdown(parseMarkdown('第一行\n\n第二行\n')), '第一行\n\n第二行\n');
  // Multiple consecutive blank lines preserved verbatim
  const fiveNewlines = '上文\n\n\n\n\n如\n';
  const doc = parseMarkdown(fiveNewlines);
  assert.equal(doc.childCount, 6);
  assert.equal(serializeMarkdown(doc), fiveNewlines);

  // Backspace 5 times before 如 deletes exactly 1 newline per Backspace
  const ctx = createEditorState(fiveNewlines);
  for (let remaining = 4; remaining >= 0; remaining--) {
    ctx.setSelection(posOfText(ctx.state.doc, '如', 0));
    assert.equal(ctx.press('Backspace'), true);
    assert.equal(ctx.value, '上文' + '\n'.repeat(remaining) + '如\n');
  }
  assert.equal(ctx.value, '上文如\n');

  // Single Backspace undo/redo round-trip
  const undoCtx = createEditorState(fiveNewlines);
  undoCtx.setSelection(posOfText(undoCtx.state.doc, '如', 0));
  assert.equal(undoCtx.press('Backspace'), true);
  assert.equal(undoCtx.value, '上文\n\n\n\n如\n');
  assert.equal(undoCtx.run(undo), true);
  assert.equal(undoCtx.value, fiveNewlines);
  assert.equal(undoCtx.run(redo), true);
  assert.equal(undoCtx.value, '上文\n\n\n\n如\n');
});

test('空行输入：在段间空行打字与删除空行', () => {
  const source = 'RabbitMQ 确认接收成功\n\n程序突然宕机\n还没有来得及更新。\n';
  const ctx = createEditorState(source);
  assert.equal(ctx.state.doc.childCount, 4);
  // Paragraph 1 is the blank line!
  const blankLinePos = ctx.state.doc.child(0).nodeSize + 1;
  ctx.setSelection(blankLinePos);
  ctx.typeText('补充');
  assert.equal(ctx.value, source.replace('\n\n', '\n补充\n'));
  ctx.run(undo);
  assert.equal(ctx.value, source);

  // Delete blank line with Backspace
  ctx.setSelection(blankLinePos);
  ctx.press('Backspace');
  assert.equal(ctx.value, source.replace('\n\n', '\n'));
});

test('反引号行内代码与代码围栏：单反引号、双反引号、未闭合、三反引号 Enter 建块与嵌套围栏防逃逸', () => {
  // Typing `code` via input rule
  const ctx = createEditorState('');
  ctx.setSelection(1);
  ctx.typeText('使用 `foo_bar` 测试');
  assert.equal(ctx.value, '使用 `foo_bar` 测试\n');
  // Typing after inline code must NOT stay trapped inside code mark
  ctx.typeText('普通文字');
  assert.equal(ctx.value, '使用 `foo_bar` 测试普通文字\n');

  // Double backticks wrapping a literal backtick (including space-padded `` ` ``)
  const ctx2 = createEditorState('');
  ctx2.setSelection(1);
  ctx2.typeText('嵌套 ``a ` b`` 与 `` ` `` 正常');
  assert.equal(ctx2.value, '嵌套 ``a ` b`` 与 `` ` `` 正常\n');
  assert.equal(serializeMarkdown(parseMarkdown(ctx2.value)), '嵌套 ``a ` b`` 与 `` ` `` 正常\n');

  // Empty heading stays a heading on Backspace; deleting empty paragraph above heading preserves heading
  const emptyH = createEditorState('## \n');
  emptyH.setSelection(1);
  emptyH.press('Backspace');
  assert.equal(emptyH.state.doc.firstChild.type.name, 'heading');
  assert.equal(emptyH.state.doc.firstChild.attrs.level, 2);

  const aboveH = createEditorState('\n## 标题\n');
  assert.equal(aboveH.state.doc.childCount, 2);
  aboveH.setSelection(posOfText(aboveH.state.doc, '标题', 0));
  aboveH.press('Backspace');
  assert.equal(aboveH.state.doc.childCount, 1);
  assert.equal(aboveH.state.doc.firstChild.type.name, 'heading');
  assert.equal(aboveH.value, '## 标题\n');

  // Unclosed backtick stays harmless literal text, never corrupts rest of paragraph
  const ctx3 = createEditorState('');
  ctx3.setSelection(1);
  ctx3.typeText('未闭合 ` 符号不影响后续');
  assert.equal(ctx3.value, '未闭合 ` 符号不影响后续\n');
  assert.equal(serializeMarkdown(parseMarkdown(ctx3.value)), '未闭合 ` 符号不影响后续\n');

  // Triple backticks + language only converts to code_block on Enter
  const ctx4 = createEditorState('');
  ctx4.setSelection(1);
  ctx4.typeText('```js');
  assert.equal(ctx4.state.doc.firstChild.type.name, 'paragraph');
  ctx4.press('Enter');
  assert.equal(ctx4.state.doc.firstChild.type.name, 'code_block');
  assert.equal(ctx4.state.doc.firstChild.attrs.language, 'js');
  ctx4.typeText('const x = 1;');
  assert.equal(ctx4.value, '```js\nconst x = 1;\n```\n');

  // Tilde fence ~~~map round-trips cleanly
  const tilde = '~~~map\ngraph TD\nA --> B\n~~~\n';
  const parsedTilde = parseMarkdown(tilde);
  assert.equal(parsedTilde.firstChild.type.name, 'code_block');
  assert.equal(parsedTilde.firstChild.attrs.language, 'map');
  assert.equal(parsedTilde.firstChild.attrs.fence, '~~~');
  assert.equal(serializeMarkdown(parsedTilde), tilde);

  // Code block containing interior ``` automatically lengthens outer fence on serialize
  const nestedDoc = markdownSchema.nodes.doc.create(null, [
    markdownSchema.nodes.code_block.create({language: 'md', fence: '```'}, markdownSchema.text('```\ninner\n```')),
  ]);
  const serializedNested = serializeMarkdown(nestedDoc);
  assert.equal(serializedNested, '````md\n```\ninner\n```\n````\n');
  assert.equal(parseMarkdown(serializedNested).firstChild.textContent, '```\ninner\n```');
});

test('标题快捷键、段首回车、有序列表项转标题与编号延续守卫', () => {
  // Heading toggle 1..5
  for (let level = 1; level <= 5; level++) {
    const ctx = createEditorState('正文\n');
    ctx.setSelection(posOfText(ctx.state.doc, '正文', 2));
    assert.equal(ctx.run(toggleHeadingCommand(level)), true);
    assert.equal(ctx.value, '#'.repeat(level) + ' 正文\n');
    ctx.run(undo);
    assert.equal(ctx.value, '正文\n');
    ctx.run(redo);
    assert.equal(ctx.value, '#'.repeat(level) + ' 正文\n');
    ctx.run(toggleHeadingCommand(level));
    assert.equal(ctx.value, '正文\n');
  }

  // Enter and Shift+Enter at start of top-level heading inserts empty paragraph above
  const hctx = createEditorState('## 标题\n');
  hctx.setSelection(1);
  hctx.press('Shift-Enter');
  assert.equal(hctx.state.doc.childCount, 2);
  assert.equal(hctx.state.doc.child(0).type.name, 'paragraph');
  assert.equal(hctx.state.doc.child(1).type.name, 'heading');
  assert.equal(hctx.value, '\n## 标题\n');
  assert.equal(serializeMarkdown(parseMarkdown(hctx.value)), '\n## 标题\n');

  // Enter at end of numbered heading arms headingContinuation guard
  const nctx = createEditorState('# 1.你好\n');
  nctx.setSelection(posOfText(nctx.state.doc, '1.你好', 4));
  nctx.press('Enter');
  assert.equal(nctx.editor.headingContinuation?.marker, '2.');

  // Ordered list item -> heading splits list and preserves numbering
  const lctx = createEditorState('1. 前文\n2. 中间**内容**\n3. 后文\n');
  lctx.setSelection(posOfText(lctx.state.doc, '中间', 1));
  lctx.run(toggleHeadingCommand(3));
  assert.equal(lctx.value, '1. 前文\n\n### 2. 中间**内容**\n\n3. 后文\n');
});

test('列表快捷键、列表续行退格、列表代码块与续号回车', () => {
  // Multi-paragraph selection spanning blank line becomes 2 list items
  const ctx = createEditorState('第一段\n\n第二段\n');
  ctx.setSelection(1, ctx.state.doc.content.size - 1);
  ctx.run(toggleListCommand('ordered_list'));
  assert.equal(ctx.value, '1. 第一段\n2. 第二段\n');
  ctx.run(toggleListCommand('bullet_list'));
  assert.equal(ctx.value, '- 第一段\n- 第二段\n');

  // List backspace: Enter creates 2nd item -> 1st Backspace creates continuation in 1st item -> 2nd Backspace exits list
  const bctx = createEditorState('* dist.tgz\n\n## 后文\n');
  bctx.setSelection(posOfText(bctx.state.doc, 'dist.tgz', 8));
  bctx.press('Enter');
  assert.equal(bctx.state.doc.firstChild.childCount, 2);
  bctx.press('Backspace');
  assert.equal(bctx.state.doc.firstChild.childCount, 1);
  assert.equal(bctx.state.doc.firstChild.firstChild.childCount, 2); // continuation para inside item 1
  bctx.press('Backspace');
  assert.equal(bctx.state.doc.child(1).type.name, 'paragraph'); // exited list
  bctx.typeText('文字');
  assert.equal(bctx.value, '* dist.tgz\n\n文字\n\n## 后文\n');

  // Command+K on empty 2nd ordered list item attaches code block to 1st item
  const cctx = createEditorState('1. 你好\n2. \n');
  const secondItemParaPos = cctx.state.doc.firstChild.firstChild.nodeSize + 3;
  cctx.setSelection(secondItemParaPos);
  cctx.run(insertCodeBlockCommand);
  assert.equal(cctx.state.doc.firstChild.childCount, 1);
  assert.equal(cctx.state.doc.firstChild.firstChild.child(1).type.name, 'code_block');

  // ArrowDown at end of list code block creates trailing paragraph; Enter on it continues numbered list
  cctx.press('ArrowDown');
  assert.equal(cctx.state.doc.firstChild.firstChild.childCount, 3);
  cctx.press('Enter');
  assert.equal(cctx.state.doc.firstChild.childCount, 2);
  cctx.typeText('继续');
  assert.match(cctx.value, /1\. 你好[\s\S]*2\. 继续/);
});

test('表格解析、序列化、对齐保留、调整大小与 Tab 单元格切换', () => {
  const source = '前文\n\n| A | B | C |\n| :--- | :---: | ---: |\n| 一 **加粗** | 二 | 三 |\n\n后文\n';
  const doc = parseMarkdown(source);
  assert.equal(serializeMarkdown(doc), source);
  const table = doc.child(1);
  assert.equal(table.firstChild.firstChild.child(0).attrs.align, 'left');
  assert.equal(table.firstChild.firstChild.child(1).attrs.align, 'center');
  assert.equal(table.firstChild.firstChild.child(2).attrs.align, 'right');

  // Resize preserves inline formatting and alignments
  const resized = createTableNode(4, 4, table);
  assert.equal(resized.firstChild.firstChild.childCount, 4);
  assert.equal(resized.child(1).childCount, 3);
  assert.equal(resized.firstChild.firstChild.child(1).attrs.align, 'center');
  const resizedDoc = markdownSchema.nodes.doc.create(null, [resized]);
  assert.match(serializeMarkdown(resizedDoc), /\| 一 \*\*加粗\*\* \| 二 \| 三 \|  \|/);

  // 1x1 header-only table works cleanly
  const oneByOne = createTableNode(1, 1);
  assert.equal(oneByOne.childCount, 1);
  assert.equal(serializeMarkdown(markdownSchema.nodes.doc.create(null, [oneByOne])), '|  |\n| --- |\n');

  // Tab moves between cells
  const tctx = createEditorState(source);
  const posA = posOfText(tctx.state.doc, 'A', 1);
  const posB = posOfText(tctx.state.doc, 'B', 0);
  tctx.setSelection(posA);
  tctx.press('Tab');
  assert.equal(tctx.state.selection.from, posB);
});

test('任务列表、原生 HTML 块、Frontmatter、前导空格与技术下划线保真', () => {
  // Task list
  const taskSrc = '- [ ] 待办\n- [x] 已完成\n';
  assert.equal(serializeMarkdown(parseMarkdown(taskSrc)), taskSrc);

  // Native HTML block round-trip
  const htmlSrc = '<details>\n<summary>展开</summary>\n\n内容\n</details>\n';
  const htmlDoc = parseMarkdown(htmlSrc);
  assert.equal(htmlDoc.firstChild.type.name, 'html_block');
  assert.equal(serializeMarkdown(htmlDoc), htmlSrc);

  // Frontmatter round-trip
  const fmSrc = '---\ntitle: 测试\n---\n\n正文\n';
  const fmDoc = parseMarkdown(fmSrc);
  assert.equal(fmDoc.firstChild.type.name, 'frontmatter');
  assert.equal(serializeMarkdown(fmDoc), fmSrc);

  // Leading 4 spaces preserved (indented code blocks disabled)
  const tabSrc = '    缩进正文\n';
  const tabDoc = parseMarkdown(tabSrc);
  assert.equal(tabDoc.firstChild.type.name, 'paragraph');
  assert.equal(tabDoc.firstChild.textContent, '    缩进正文');
  assert.equal(serializeMarkdown(tabDoc), tabSrc);

  // Intraword underscores (e.g. user_id) not uglified with backslashes
  const idSrc = '字段 user_id 与 access_token 和 if (a < b) { run(); }\n';
  assert.equal(serializeMarkdown(parseMarkdown(idSrc)), idSrc);
});

test('base64 图片（含 AVIF 等格式）解析为图片节点且序列化保真', () => {
  const formats = [
    'data:image/avif;base64,AAAAIGZ0eXBhdmlm',
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/jpeg;base64,/9j/4AAQ',
    'data:image/webp;base64,UklGRg==',
    'data:image/gif;base64,R0lGODlh',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:image/bmp;base64,Qk0=',
    'data:image/x-icon;base64,AAABAAE=',
  ];
  for (const dataUrl of formats) {
    const src = `![图片](${dataUrl})\n`;
    const doc = parseMarkdown(src);
    const img = doc.firstChild?.firstChild;
    assert.equal(img?.type.name, 'image', `应解析为图片节点: ${dataUrl}`);
    assert.equal(img.attrs.src, dataUrl);
    assert.equal(img.attrs.alt, '图片');
    assert.equal(serializeMarkdown(doc), src);
  }

  // Reference-style AVIF base64 image
  const refDoc = parseMarkdown('![截图][img1]\n\n[img1]: data:image/avif;base64,AAAA\n');
  const refImg = refDoc.firstChild?.firstChild;
  assert.equal(refImg?.type.name, 'image');
  assert.equal(refImg.attrs.src, 'data:image/avif;base64,AAAA');

  // Unsafe schemes remain blocked
  for (const unsafe of ['![x](javascript:alert(1))', '![x](data:text/html;base64,PHNjcmlwdD4=)']) {
    const doc = parseMarkdown(unsafe);
    assert.notEqual(doc.firstChild?.firstChild?.type.name, 'image');
  }
});
