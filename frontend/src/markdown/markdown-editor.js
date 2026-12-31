import {
  EditorState,
  EditorView,
  Fragment,
  Slice,
  TextSelection,
  baseKeymap,
  dropCursor,
  gapCursor,
  history,
  keymap,
  redo,
  undo,
} from '../vendor/prosemirror/prosemirror.js';
import {markdownSchema} from './pm-schema.js';
import {parseMarkdown, serializeMarkdown} from './pm-markdown.js';
import {createNodeViews} from './pm-nodeviews.js';
import {
  buildInputRules,
  buildKeymap,
  canFormatBlock,
  createTableNode,
  insertCodeBlockCommand,
  isInsideNode,
  toggleHeadingCommand,
  toggleListCommand,
} from './pm-commands.js';
import {bindCodeHighlights} from './code-highlights.js';
import {documentAssetBase} from '../document/document-mode.js';
import {TableDialog} from './table-dialog.js';
import {bindImageImport} from './image-import.js';

const schema = markdownSchema;

function isEmptyDoc(doc) {
  return doc.childCount === 1
    && doc.firstChild.type === schema.nodes.paragraph
    && doc.firstChild.content.size === 0;
}

export class MarkdownEditor {
  constructor({container, onInput, onComposition, onBeforeInput, onOutline, images, createView}) {
    Object.assign(this, {container, onInput, onComposition, onBeforeInput, onOutline, _createView: createView});
    this.loaded = false;
    this.composing = false;
    this.readOnly = true;
    this.source = '';
    this.normalized = '';
    this.bom = false;
    this.session = '';
    this.path = '';
    this.assetBase = '';
    this.imageGeneration = 0;
    this.pastePlainText = true;
    this.headingContinuation = null;
    this._loading = false;

    if (images) bindImageImport(this, images);

    this._mount();
    this.editor = {
      getValue: () => this.getValue(),
      setValue: (value, clearStack = true) => this._setValue(value, clearStack),
      insertMD: text => this.insertMarkdown(text),
      focus: () => this.focus(),
      disabled: () => this.setReadOnly(true),
      enable: () => this.setReadOnly(false),
    };
    this.ready = Promise.resolve();
  }

  _createState(doc) {
    return EditorState.create({
      doc,
      plugins: [
        buildInputRules(),
        keymap(buildKeymap(this)),
        keymap(baseKeymap),
        history(),
        dropCursor(),
        gapCursor(),
      ],
    });
  }

  _mount() {
    const viewProps = {
      state: this._createState(parseMarkdown('')),
      editable: () => !this.readOnly,
      nodeViews: createNodeViews(this),
      attributes: {
        class: 'pm-editor',
        role: 'textbox',
        'aria-label': 'Markdown 正文编辑器',
        'aria-multiline': 'true',
        'aria-readonly': 'true',
        'data-placeholder': '从这里开始写作…',
      },
      dispatchTransaction: tr => this._dispatchTransaction(tr),
      handleDOMEvents: {
        beforeinput: (_view, event) => this._handleBeforeInput(event),
        paste: (_view, event) => this._handlePaste(event),
        pointerdown: () => {
          this.headingContinuation = null;
          return false;
        },
        keydown: (_view, event) => this._handleKeydown(event),
        compositionstart: () => {
          this.headingContinuation = null;
          this.composing = true;
          this.onComposition?.(true);
          return false;
        },
        compositionend: () => {
          this.composing = false;
          this.onComposition?.(false);
          queueMicrotask(() => this.flush());
          return false;
        },
      },
    };
    const view = this._createView
      ? this._createView(this.container, viewProps)
      : (() => {
          const shell = document.createElement('div');
          shell.className = 'pm-shell';
          this.container.append(shell);
          return new EditorView(shell, viewProps);
        })();

    this.view = view;
    this.editable = view.dom;
    this._syncEmptyState();
    this.setHighlightsVisible = bindCodeHighlights(this.editable);
  }

  _dispatchTransaction(tr) {
    if (!this.view) return;
    if (tr.docChanged && !this._loading) {
      if (this.readOnly) return;
      if (!this.composing && !this.onBeforeInput(this.currentSource(), {type: 'transaction'})) return;
    }
    const nextState = this.view.state.apply(tr);
    this.view.updateState(nextState);
    this._syncEmptyState();
    if (tr.docChanged && !this._loading && !this.composing) {
      this.flush();
    }
  }

  _syncEmptyState() {
    if (!this.editable || !this.view) return;
    if (isEmptyDoc(this.view.state.doc)) {
      this.editable.setAttribute('data-empty', 'true');
    } else {
      this.editable.removeAttribute('data-empty');
    }
  }

  _handleBeforeInput(event) {
    // Reject browser-native rich-text formatting commands outside our model
    if (event.inputType?.startsWith('format')) {
      event.preventDefault();
      return true;
    }
    if (this.readOnly || !this.onBeforeInput(this.currentSource(), event)) {
      event.preventDefault();
      return true;
    }
    // Guard against macOS WebKit auto-inserting "2. " after pressing Enter on a numbered heading
    const pending = this.headingContinuation;
    this.headingContinuation = null;
    if (
      pending
      && !this.composing
      && !event.isComposing
      && event.inputType === 'insertText'
      && event.data?.trimEnd() === pending.marker
      && this.getValue() === pending.source
    ) {
      const {$from, empty} = this.view.state.selection;
      if (
        empty
        && $from.depth === 1
        && $from.parent.type === schema.nodes.paragraph
        && $from.parent.content.size === 0
      ) {
        const index = $from.index(0);
        if (index > 0 && this.view.state.doc.child(index - 1).type === schema.nodes.heading) {
          event.preventDefault();
          return true;
        }
      }
    }
    return false;
  }

  _handlePaste(event) {
    this.headingContinuation = null;
    const clipboard = event.clipboardData;
    const text = clipboard?.getData('text/plain') || '';
    if (this.readOnly || !this.onBeforeInput(this.currentSource(), {data: text})) {
      event.preventDefault();
      return true;
    }
    if (!this.pastePlainText) {
      return false; // Let ProseMirror parse rich HTML clipboard natively
    }
    if (!clipboard?.types.includes('text/plain')) return false;
    event.preventDefault();
    if (!text) return true;
    this.insertPlainText(text.replace(/\r\n?/g, '\n'));
    return true;
  }

  insertPlainText(text) {
    if (!this.view || this.readOnly) return;
    const {state} = this.view;
    if (isInsideNode(state, 'code_block', 'frontmatter') || !text.includes('\n')) {
      this.view.dispatch(state.tr.insertText(text).scrollIntoView());
      return;
    }
    // Multi-line plain paste inside paragraphs/lists: split into consecutive paragraph nodes
    // so every newline (including blank lines) is preserved verbatim.
    const lines = text.split('\n');
    const nodes = lines.map(line =>
      schema.nodes.paragraph.create(null, line ? [schema.text(line)] : null),
    );
    const slice = new Slice(Fragment.from(nodes), 1, 1);
    const tr = state.tr.replaceSelection(slice).scrollIntoView();
    this.view.dispatch(tr);
  }

  _handleKeydown(event) {
    this.headingContinuation = null;
    if (!event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
    const key = event.key.toLowerCase();
    const isHeading = /^[1-5]$/.test(key);
    const command = isHeading ? 'headings' : ({'[': 'ordered-list', ']': 'list', k: 'code', t: 'table'})[key];
    if (!command) return false;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (!this.loaded || this.readOnly || this.composing || event.isComposing || event.keyCode === 229 || event.repeat) {
      return true;
    }
    if (!canFormatBlock(this.view.state)) return true;
    if (!this.onBeforeInput(this.currentSource(), event)) return true;

    if (command === 'table') {
      const {from, to} = this.view.state.selection;
      void this.insertTable({from, to});
      return true;
    }
    if (isHeading) {
      toggleHeadingCommand(Number(key))(this.view.state, tr => this.view.dispatch(tr));
      return true;
    }
    if (command === 'ordered-list') {
      toggleListCommand('ordered_list')(this.view.state, tr => this.view.dispatch(tr));
      return true;
    }
    if (command === 'list') {
      toggleListCommand('bullet_list')(this.view.state, tr => this.view.dispatch(tr));
      return true;
    }
    if (command === 'code') {
      insertCodeBlockCommand(this.view.state, tr => this.view.dispatch(tr));
      return true;
    }
    return false;
  }

  insertMarkdown(mdText, savedSelection = null) {
    if (!this.view || this.readOnly) return;
    const parsed = parseMarkdown(mdText);
    const {state} = this.view;
    let tr = state.tr;
    if (savedSelection && savedSelection.from <= state.doc.content.size && savedSelection.to <= state.doc.content.size) {
      tr = tr.setSelection(TextSelection.create(state.doc, savedSelection.from, savedSelection.to));
    }
    if (parsed.childCount === 1 && parsed.firstChild.type === schema.nodes.paragraph) {
      const slice = new Slice(parsed.firstChild.content, 0, 0);
      tr = tr.replaceSelection(slice);
    } else {
      const slice = new Slice(parsed.content, 0, 0);
      tr = tr.replaceSelection(slice);
    }
    this.view.dispatch(tr.scrollIntoView());
  }

  async insertTable(savedSelection) {
    if (this.tableDialog?.element.open) return;
    const source = this.currentSource();
    const session = this.session;
    const path = this.path;
    this.tableDialog ??= new TableDialog();
    const size = await this.tableDialog.open();
    if (
      !this.loaded
      || this.readOnly
      || this.session !== session
      || this.path !== path
      || this.currentSource() !== source
    ) {
      return;
    }
    this.editable.focus({preventScroll: true});
    if (!size) return;
    const {rows, columns} = size;
    if (!this.onBeforeInput(source, {data: 'table'})) return;

    const existing = new Set(this.editable.querySelectorAll('table'));
    this.tableActions?.rememberLayouts();

    const {state} = this.view;
    const pos = Math.min(savedSelection?.to ?? state.selection.to, state.doc.content.size);
    const $pos = state.doc.resolve(pos);
    const tableNode = createTableNode(rows, columns);
    const tr = state.tr;
    let tablePos;
    if ($pos.depth === 1 && $pos.parent.type === schema.nodes.paragraph && $pos.parent.content.size === 0) {
      tablePos = $pos.before(1);
      tr.replaceWith(tablePos, $pos.after(1), tableNode);
    } else {
      tablePos = $pos.after(1);
      tr.insert(tablePos, tableNode);
    }
    // Place caret inside first header cell (table -> thead -> tr -> th = +4)
    tr.setSelection(TextSelection.create(tr.doc, tablePos + 4));
    this.view.dispatch(tr.scrollIntoView());

    const inserted = [...this.editable.querySelectorAll('table')].find(t => !existing.has(t));
    if (inserted) {
      this.tableActions?.inserted(inserted);
      inserted.querySelector('th,td')?.scrollIntoView({block: 'nearest'});
    }
  }

  _findTablePos(tableDom) {
    let found = null;
    this.view.state.doc.descendants((node, pos) => {
      if (found !== null) return false;
      if (node.type === schema.nodes.table) {
        const dom = this.view.nodeDOM(pos);
        if (dom === tableDom || dom?.contains?.(tableDom)) {
          found = {node, pos};
          return false;
        }
      }
      return true;
    });
    return found;
  }

  _findCodeBlockPos(bodyDom) {
    const blockDom = bodyDom?.closest?.('[data-type="code-block"]');
    let found = null;
    this.view.state.doc.descendants((node, pos) => {
      if (found !== null) return false;
      if (node.type === schema.nodes.code_block) {
        const dom = this.view.nodeDOM(pos);
        if (dom === blockDom || dom?.contains?.(bodyDom)) {
          found = {node, pos};
          return false;
        }
      }
      return true;
    });
    return found;
  }

  replaceCodeSource(body, source) {
    if (
      !this.loaded
      || this.readOnly
      || this.composing
      || !this.editable.contains(body)
      || !this.onBeforeInput(this.currentSource(), {data: source})
    ) {
      return;
    }
    const found = this._findCodeBlockPos(body);
    if (!found) return;
    const {node, pos} = found;
    const tr = this.view.state.tr;
    if (source) {
      tr.replaceWith(pos + 1, pos + 1 + node.content.size, schema.text(source));
    } else {
      tr.delete(pos + 1, pos + 1 + node.content.size);
    }
    this.view.dispatch(tr);
  }

  replaceTable(tableDom, replacement) {
    if (
      !this.loaded
      || this.readOnly
      || this.composing
      || !this.editable.contains(tableDom)
      || !this.onBeforeInput(this.currentSource(), {data: typeof replacement === 'string' ? replacement : 'table'})
    ) {
      return false;
    }
    const found = this._findTablePos(tableDom);
    if (!found) return false;
    const index = this.tableActions?.tableIndex(tableDom);
    this.tableActions?.rememberLayouts();
    this.editable.focus({preventScroll: true});

    const {node, pos} = found;
    const isDelete = !replacement || (typeof replacement === 'string' && !replacement.includes('<table'));
    const tr = this.view.state.tr;
    if (isDelete) {
      const para = schema.nodes.paragraph.create();
      tr.replaceWith(pos, pos + node.nodeSize, para);
      tr.setSelection(TextSelection.create(tr.doc, pos + 1));
      this.view.dispatch(tr.scrollIntoView());
      this.tableActions?.removed(index);
      return true;
    }

    const nextTable = typeof replacement === 'object' ? replacement : createTableNode(2, 2, node);
    tr.replaceWith(pos, pos + node.nodeSize, nextTable);
    tr.setSelection(TextSelection.create(tr.doc, pos + 4));
    this.view.dispatch(tr.scrollIntoView());
    this.tableActions?.rememberLayouts();
    return true;
  }

  async resizeTable(tableDom) {
    if (
      !this.loaded
      || this.readOnly
      || this.composing
      || !this.editable.contains(tableDom)
      || this.tableDialog?.element.open
    ) {
      return;
    }
    const source = this.currentSource();
    const session = this.session;
    const path = this.path;
    const originSelection = this.view.state.selection;
    const rows = tableDom.rows.length;
    const columns = tableDom.rows[0]?.cells.length || 1;
    const requiresConfirmation = (rowCount, columnCount) =>
      [...tableDom.rows].some((row, rowIndex) =>
        [...row.cells].some((cell, columnIndex) =>
          (rowIndex >= rowCount || columnIndex >= columnCount)
          && (cell.textContent.replace(/\u200b/g, '').trim() || cell.querySelector('img')),
        ),
      );
    this.tableDialog ??= new TableDialog();
    const size = await this.tableDialog.open({rows, columns, title: '调整表格', action: '应用', requiresConfirmation});
    if (
      !this.loaded
      || this.readOnly
      || this.session !== session
      || this.path !== path
      || this.currentSource() !== source
      || !this.editable.contains(tableDom)
    ) {
      return;
    }
    this.editable.focus({preventScroll: true});
    if (!size) {
      if (originSelection) {
        this.view.dispatch(this.view.state.tr.setSelection(originSelection));
      }
      return;
    }
    if (size.rows === rows && size.columns === columns) return;
    const found = this._findTablePos(tableDom);
    if (!found) return;
    const nextTable = createTableNode(size.rows, size.columns, found.node);
    this.replaceTable(tableDom, nextTable);
  }

  _setValue(value, clearStack = true) {
    const doc = parseMarkdown(value);
    this._loading = true;
    try {
      if (clearStack) {
        this.view.updateState(this._createState(doc));
      } else {
        const tr = this.view.state.tr.replaceWith(0, this.view.state.doc.content.size, doc.content);
        this.view.updateState(this.view.state.apply(tr));
      }
      this._syncEmptyState();
    } finally {
      this._loading = false;
    }
  }

  getValue() {
    if (!this.view) return '';
    return serializeMarkdown(this.view.state.doc);
  }

  load(source, {session, path, reset = false} = {}) {
    this.headingContinuation = null;
    if (!reset && this.loaded && this.source === source && this.session === session && this.path === path) {
      this.onOutline?.();
      return;
    }
    this.codeViewer?.dismiss();
    this.tableDialog?.finish();
    this.tableActions?.reset();
    this.loaded = false;
    this.imageGeneration++;
    this.source = source;
    this.session = session;
    this.path = path;
    this.assetBase = session && path ? documentAssetBase(session, path) : '';
    this.bom = source.startsWith('\uFEFF');
    this._setValue(this.bom ? source.slice(1) : source, true);
    this.normalized = this.getValue();
    this.loaded = true;
    if (reset) this.scrollElement.scrollTop = 0;
    this.onOutline?.();
  }

  flush() {
    if (!this.loaded || this.composing || this.readOnly) return;
    const value = this.getValue();
    if (value === this.normalized) return;
    this.normalized = value;
    this.source = (this.bom ? '\uFEFF' : '') + value;
    this.onInput(this.source);
    this.onOutline?.();
  }

  currentSource() {
    const value = this.getValue();
    return value === this.normalized ? this.source : (this.bom ? '\uFEFF' : '') + value;
  }

  setReadOnly(value) {
    value = !!value;
    if (value) this.tableDialog?.finish();
    if (this.readOnly === value) return;
    this.headingContinuation = null;
    this.readOnly = value;
    this.view.setProps({editable: () => !this.readOnly});
    this.editable.setAttribute('aria-readonly', String(value));
    for (const info of this.editable.querySelectorAll('[data-type="code-block-info"]')) {
      info.contentEditable = value ? 'false' : 'true';
    }
  }

  get scrollElement() {
    return this.editable;
  }

  headings() {
    return [...this.editable.querySelectorAll('h1,h2,h3,h4,h5,h6')]
      .filter(el => !el.closest('[data-type="html-block"]'))
      .map((element, index) => ({
        id: 'markdown-heading-' + index,
        level: Number(element.tagName.slice(1)),
        label: element.textContent.replace(/\u200B/g, '').trim(),
        element,
      }));
  }

  focusHeading(id) {
    const heading = this.headings().find(h => h.id === id);
    heading?.element.scrollIntoView({block: 'start'});
    return !!heading;
  }

  focusAnchor(hash) {
    if (!hash) return false;
    const id = decodeURIComponent(hash.replace(/^#/, ''));
    const heading = this.headings().find(h =>
      h.element.id === id || h.label === id,
    );
    heading?.element.scrollIntoView({block: 'start'});
    return !!heading;
  }

  undo() {
    if (!this.view || this.readOnly) return false;
    return undo(this.view.state, tr => this.view.dispatch(tr));
  }

  redo() {
    if (!this.view || this.readOnly) return false;
    return redo(this.view.state, tr => this.view.dispatch(tr));
  }

  focus() {
    this.view?.focus();
  }

  clear() {
    this.imageGeneration++;
    this.codeViewer?.dismiss();
    this.tableDialog?.finish();
    this.tableActions?.reset();
    this.loaded = false;
    this.assetBase = '';
    this._setValue('', true);
    this.source = '';
    this.normalized = this.getValue();
  }
}
