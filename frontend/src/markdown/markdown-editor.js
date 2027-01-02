import {
  EditorState,
  EditorView,
  Fragment,
  Plugin,
  Slice,
  TextSelection,
  baseKeymap,
  closeHistory,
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
  handleModEnter,
  insertCodeBlockCommand,
  isInsideNode,
  toggleBlockquoteCommand,
  toggleHeadingCommand,
  toggleListCommand,
  toggleMarkSimple,
} from './pm-commands.js';
import {bindCodeHighlights} from './code-highlights.js';
import {documentAssetBase} from '../document/document-mode.js';
import {TableDialog} from './table-dialog.js';
import {bindImageImport} from './image-import.js';
import {bindImageContextMenu} from './image-menu.js';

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
    this._composingHeadingLevel = null;
    this._loading = false;
    this._pendingFocusScroll = null;

    if (images) bindImageImport(this, images);
    this.imageMenu = bindImageContextMenu(this, images);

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
    const headingPreservationGuard = new Plugin({
      appendTransaction: (transactions, oldState, newState) => {
        if (this._loading) return null;
        if (!transactions.some(tr => tr.docChanged)) return null;
        if (transactions.some(tr => tr.getMeta('explicitBlockChange') || tr.getMeta('history$'))) return null;
        const oldFrom = oldState.selection.$from;
        const oldTo = oldState.selection.$to;
        const {$from} = newState.selection;
        const isSpuriousBreak = $from.parent.childCount === 1
          && $from.parent.firstChild.type === schema.nodes.hard_break
          && !(oldFrom.parent.childCount === 1 && oldFrom.parent.firstChild.type === schema.nodes.hard_break);
        // Guard against macOS WebKit deleteCompositionText downgrading a heading or leaving a spurious lone <br>
        if (this.composing && this._composingHeadingLevel) {
          const isDowngraded = $from.parent.type === schema.nodes.paragraph && oldFrom.parent.type === schema.nodes.heading;
          if (isDowngraded || (isSpuriousBreak && $from.parent.type === schema.nodes.heading)) {
            const tr = newState.tr;
            if (isSpuriousBreak) tr.delete($from.start(), $from.start() + $from.parent.content.size);
            if (isDowngraded) tr.setNodeMarkup(tr.mapping.map($from.before()), schema.nodes.heading, {level: this._composingHeadingLevel});
            return tr;
          }
        }
        if (
          $from.parent.type === schema.nodes.paragraph
          && oldFrom.sameParent(oldTo)
          && oldFrom.parent.type === schema.nodes.heading
          && ($from.parent.content.size === 0 || isSpuriousBreak)
          && oldFrom.before() === $from.before()
        ) {
          const tr = newState.tr;
          if (isSpuriousBreak) tr.delete($from.start(), $from.start() + $from.parent.content.size);
          tr.setNodeMarkup(tr.mapping.map($from.before()), schema.nodes.heading, {level: oldFrom.parent.attrs.level});
          return tr;
        }
        return null;
      },
    });
    return EditorState.create({
      doc,
      plugins: [
        headingPreservationGuard,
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
      scrollThreshold: 0,
      scrollMargin: {top: 24, bottom: 32, left: 0, right: 0},
      dispatchTransaction: tr => this._dispatchTransaction(tr),
      handleDOMEvents: {
        beforeinput: (_view, event) => this._handleBeforeInput(event),
        input: (_view, event) => this._handleDomInput(event),
        paste: (_view, event) => this._handlePaste(event),
        pointerdown: () => {
          this.headingContinuation = null;
          return false;
        },
        keydown: (_view, event) => this._handleKeydown(event),
        compositionstart: () => {
          this.headingContinuation = null;
          this._syncDomSelection();
          if (this.view && !this.readOnly) {
            this.view.updateState(this.view.state.apply(closeHistory(this.view.state.tr)));
          }
          const parent = this.view?.state.selection.$from.parent;
          this._composingHeadingLevel = parent?.type === schema.nodes.heading ? parent.attrs.level : null;
          this.composing = true;
          this.onComposition?.(true);
          return false;
        },
        compositionend: () => {
          this.composing = false;
          this._composingHeadingLevel = null;
          this.onComposition?.(false);
          queueMicrotask(() => {
            if (this.view && !this.readOnly && !this.composing) {
              this.view.updateState(this.view.state.apply(closeHistory(this.view.state.tr)));
            }
            this.flush();
          });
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
    this.editable.addEventListener?.('keydown', event => {
      if (
        this.view?.input
        && event.key === 'Enter'
        && (event.metaKey || event.ctrlKey || event.altKey)
        && !event.isComposing
        && !this.composing
      ) {
        this.view.input.compositionEndedAt = 0;
      }
    }, true);
    this._syncEmptyState();
    this._bindFocusScrollGuard();
    this.setHighlightsVisible = bindCodeHighlights(this.editable);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('selectionchange', () => this._repairContainerSelection(), true);
    }
  }

  _cancelPendingFocusScroll() {
    const pending = this._pendingFocusScroll;
    if (!pending) return;
    if (pending.timer) clearTimeout(pending.timer);
    if (pending.frame && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(pending.frame);
    }
    this._pendingFocusScroll = null;
  }

  _bindFocusScrollGuard() {
    if (!this.editable?.addEventListener) return;
    const restore = () => {
      const pending = this._pendingFocusScroll;
      if (!pending || !pending.focused) return;
      const scroll = this.scrollElement;
      if (scroll.scrollTop !== pending.top) scroll.scrollTop = pending.top;
      if (scroll.scrollLeft !== pending.left) scroll.scrollLeft = pending.left;
    };
    this.editable.addEventListener('mousedown', event => {
      if (event.button !== 0 || this.readOnly || this.view?.hasFocus?.()) return;
      this._cancelPendingFocusScroll();
      const scroll = this.scrollElement;
      const pending = {top: scroll.scrollTop, left: scroll.scrollLeft, focused: false, timer: 0, frame: 0};
      this._pendingFocusScroll = pending;
      // Schedule cleanup in a macrotask (not microtask): WebKit drains microtasks
      // between capture and bubble listeners, which would cancel the guard before
      // ProseMirror's mousedown handler calls focus().
      pending.timer = setTimeout(() => {
        if (this._pendingFocusScroll !== pending) return;
        pending.timer = 0;
        if (!pending.focused) {
          this._pendingFocusScroll = null;
          return;
        }
        restore();
        if (typeof requestAnimationFrame === 'function') {
          pending.frame = requestAnimationFrame(() => {
            if (this._pendingFocusScroll !== pending) return;
            restore();
            this._pendingFocusScroll = null;
          });
        } else {
          this._pendingFocusScroll = null;
        }
      }, 0);
    }, true);
    this.editable.addEventListener('focus', () => {
      if (!this._pendingFocusScroll) return;
      this._pendingFocusScroll.focused = true;
      restore();
    });
    this.editable.addEventListener('mousedown', () => {
      if (this._pendingFocusScroll?.focused) restore();
    });
    this.editable.addEventListener('scroll', () => {
      if (this._pendingFocusScroll?.focused) restore();
    }, true);
    for (const type of ['wheel', 'keydown', 'click']) {
      this.editable.addEventListener(type, () => this._cancelPendingFocusScroll(), true);
    }
  }

  _repairContainerSelection() {
    if (!this.view || !this.editable || this.composing || this._loading) return;
    const sel = typeof window !== 'undefined' ? window.getSelection?.() : null;
    if (!sel || !sel.isCollapsed || !sel.anchorNode || !this.editable.contains(sel.anchorNode)) return;
    if (sel.anchorNode.nodeType !== 1 || !sel.anchorNode.matches?.('li, .pm-task-body')) return;
    const norm = this._normalizeDomPoint(sel.anchorNode, sel.anchorOffset);
    if (norm.node !== sel.anchorNode || norm.offset !== sel.anchorOffset) {
      try {
        sel.collapse(norm.node, norm.offset);
      } catch {
        // Ignore non-collapsible nodes
      }
    }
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

  _normalizeDomPoint(node, offset) {
    let cur = node;
    let off = offset;
    for (let guard = 0; guard < 8 && cur?.nodeType === 1; guard++) {
      if (cur.matches?.('li, .pm-task-body, blockquote, ul, ol')) {
        const children = [...cur.childNodes].filter(child =>
          !(child.nodeType === 1 && (child.tagName === 'INPUT' || (child.hasAttribute?.('data-type') && child.getAttribute('data-type') !== 'code-block'))),
        );
        if (!children.length) break;
        if (off >= cur.childNodes.length) {
          const last = children[children.length - 1];
          if (last.nodeType === 3) return {node: last, offset: last.length, bias: -1};
          cur = last;
          off = last.childNodes.length;
          continue;
        }
        if (off === 0) {
          const first = children[0];
          if (first.nodeType === 3) return {node: first, offset: 0, bias: 1};
          cur = first;
          off = 0;
          continue;
        }
      } else if (cur.matches?.('p, h1, h2, h3, h4, h5, h6, td, th')) {
        if (off >= cur.childNodes.length && cur.childNodes.length > 0) {
          const last = cur.lastChild;
          if (last.nodeType === 3) return {node: last, offset: last.length, bias: -1};
          if (last.nodeName === 'BR') return {node: cur, offset: cur.childNodes.length - 1, bias: -1};
        }
      }
      break;
    }
    return {node: cur, offset: off, bias: -1};
  }

  _syncDomSelection() {
    if (!this.view || !this.editable || this.composing || this._loading) return;
    if (typeof this.view.posAtDOM !== 'function') return;
    const sel = typeof window !== 'undefined' ? window.getSelection?.() : null;
    if (!sel || !sel.anchorNode || !this.editable.contains(sel.anchorNode) || !this.editable.contains(sel.focusNode)) return;
    const anchorEl = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    if (anchorEl?.closest?.('[data-type="code-block-info"],[data-type="code-block-close-marker"],[data-type="html-block"]')) return;
    try {
      const a = this._normalizeDomPoint(sel.anchorNode, sel.anchorOffset);
      const f = sel.isCollapsed ? a : this._normalizeDomPoint(sel.focusNode, sel.focusOffset);
      if (sel.isCollapsed && (a.node !== sel.anchorNode || a.offset !== sel.anchorOffset)) {
        try { sel.collapse(a.node, a.offset); } catch {}
      }
      const maxPos = this.view.state.doc.content.size;
      const anchorPos = Math.max(0, Math.min(maxPos, this.view.posAtDOM(a.node, a.offset, a.bias)));
      const focusPos = sel.isCollapsed
        ? anchorPos
        : Math.max(0, Math.min(maxPos, this.view.posAtDOM(f.node, f.offset, f.bias)));
      const $anchor = this.view.state.doc.resolve(anchorPos);
      const $focus = this.view.state.doc.resolve(focusPos);
      const nextSel = $anchor.parent.isTextblock && $focus.parent.isTextblock
        ? TextSelection.create(this.view.state.doc, anchorPos, focusPos)
        : TextSelection.near($anchor, a.bias);
      const curSel = this.view.state.selection;
      if (nextSel.anchor !== curSel.anchor || nextSel.head !== curSel.head) {
        const tr = this.view.state.tr.setSelection(nextSel).setMeta('addToHistory', false);
        this.view.updateState(this.view.state.apply(tr));
      }
    } catch {
      // Ignore DOM points outside ProseMirror mapping
    }
  }

  _syncCodeLanguages() {
    if (!this.editable || !this.view || this.readOnly || this._syncingLanguages) return;
    this._syncingLanguages = true;
    try {
      for (const info of this.editable.querySelectorAll('[data-type="code-block-info"]')) {
        info._commitLanguage?.();
      }
    } finally {
      this._syncingLanguages = false;
    }
  }

  _handleDomInput() {
    if (!this.editable || this.readOnly || this.composing) return;
    const sel = typeof window !== 'undefined' ? window.getSelection?.() : null;
    const node = sel?.anchorNode;
    const el = node?.nodeType === 1 ? node : node?.parentElement;
    const info = el?.closest?.('[data-type="code-block-info"]');
    if (info) info._commitLanguage?.();
    return false;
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
    if (!this.composing && !event.isComposing) {
      this._syncDomSelection();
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
    this._syncDomSelection();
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
      this.view.dispatch(closeHistory(state.tr.insertText(text)).scrollIntoView());
      return;
    }
    // Inside table cells, keep multi-line plain paste within the cell using <br>
    if (isInsideNode(state, 'table_header', 'table_cell')) {
      const lines = text.split('\n');
      const inlineNodes = [];
      lines.forEach((line, idx) => {
        if (idx > 0) inlineNodes.push(schema.nodes.hard_break.create());
        if (line) inlineNodes.push(schema.text(line));
      });
      const tr = closeHistory(state.tr.replaceSelection(new Slice(Fragment.from(inlineNodes), 0, 0))).scrollIntoView();
      this.view.dispatch(tr);
      return;
    }
    // Multi-line plain paste inside paragraphs/lists: split into consecutive paragraph nodes
    // so every newline (including blank lines) is preserved verbatim.
    const lines = text.split('\n');
    const nodes = lines.map(line =>
      schema.nodes.paragraph.create(null, line ? [schema.text(line)] : null),
    );
    const slice = new Slice(Fragment.from(nodes), 1, 1);
    const tr = closeHistory(state.tr.replaceSelection(slice)).scrollIntoView();
    this.view.dispatch(tr);
  }

  _handleKeydown(event) {
    this.headingContinuation = null;
    if (event.isComposing || event.keyCode === 229) {
      return true;
    }
    if (!this.composing) {
      this._syncDomSelection();
    }
    const key = (event.key || '').toLowerCase();
    const code = event.code || '';

    // Typora inline code (Ctrl+`) and strikethrough (Ctrl+Shift+`) shortcuts
    if (event.ctrlKey && !event.metaKey && !event.altKey) {
      const isBackquote = key === '`' || key === '~' || key === '·' || key === '～' || code === 'Backquote';
      if (!isBackquote) return false;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!this.loaded || this.readOnly || this.composing || event.isComposing || event.keyCode === 229 || event.repeat) return true;
      if (!canFormatBlock(this.view.state)) return true;
      if (!this.onBeforeInput(this.currentSource(), event)) return true;
      const mark = event.shiftKey ? schema.marks.strike : schema.marks.code;
      toggleMarkSimple(mark)(this.view.state, tr => this.view.dispatch(tr));
      return true;
    }

    if (!event.metaKey || event.ctrlKey) return false;

    // Alt+Cmd+Q: toggle blockquote
    if (event.altKey && !event.shiftKey) {
      if (key !== 'q' && code !== 'KeyQ') return false;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!this.loaded || this.readOnly || this.composing || event.isComposing || event.keyCode === 229 || event.repeat) return true;
      if (!canFormatBlock(this.view.state)) return true;
      if (!this.onBeforeInput(this.currentSource(), event)) return true;
      toggleBlockquoteCommand(this.view.state, tr => this.view.dispatch(tr));
      return true;
    }

    if (event.altKey) return false;

    // Shift+Cmd+X: toggle strikethrough
    if (event.shiftKey) {
      if (key !== 'x' && code !== 'KeyX') return false;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!this.loaded || this.readOnly || this.composing || event.isComposing || event.keyCode === 229 || event.repeat) return true;
      if (!canFormatBlock(this.view.state)) return true;
      if (!this.onBeforeInput(this.currentSource(), event)) return true;
      toggleMarkSimple(schema.marks.strike)(this.view.state, tr => this.view.dispatch(tr));
      return true;
    }

    // Cmd+Enter: exit code block or insert table row below
    if (key === 'enter' || code === 'Enter') {
      if (!this.loaded || this.readOnly || this.composing || event.isComposing || event.keyCode === 229 || event.repeat) return false;
      if (handleModEnter(this.view.state)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!this.onBeforeInput(this.currentSource(), event)) return true;
        handleModEnter(this.view.state, tr => this.view.dispatch(tr));
        return true;
      }
      return false;
    }

    const digitCodeMatch = /^Digit([1-6])$/.exec(code);
    const headingLevel = /^[1-6]$/.test(key) ? Number(key) : digitCodeMatch ? Number(digitCodeMatch[1]) : 0;
    let command = headingLevel ? 'headings' : null;
    if (!command) {
      if (key === '[' || key === '【' || code === 'BracketLeft') command = 'ordered-list';
      else if (key === ']' || key === '】' || code === 'BracketRight') command = 'list';
      else if (key === 'k' || code === 'KeyK') command = 'code';
      else if (key === 't' || code === 'KeyT') command = 'table';
      else if (key === 'b' || code === 'KeyB') command = 'bold';
      else if (key === 'i' || code === 'KeyI') command = 'italic';
    }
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
    if (command === 'headings') {
      toggleHeadingCommand(headingLevel)(this.view.state, tr => this.view.dispatch(tr));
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
    if (command === 'bold') {
      toggleMarkSimple(schema.marks.strong)(this.view.state, tr => this.view.dispatch(tr));
      return true;
    }
    if (command === 'italic') {
      toggleMarkSimple(schema.marks.em)(this.view.state, tr => this.view.dispatch(tr));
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
    } else if (parsed.firstChild.type === schema.nodes.paragraph && parsed.lastChild.type === schema.nodes.paragraph) {
      const slice = new Slice(parsed.content, 1, 1);
      tr = tr.replaceSelection(slice);
    } else {
      const slice = new Slice(parsed.content, 0, 0);
      tr = tr.replaceSelection(slice);
    }
    this.view.dispatch(closeHistory(tr).scrollIntoView());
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

  _findImagePos(imageDom) {
    let found = null;
    this.view.state.doc.descendants((node, pos) => {
      if (found !== null) return false;
      if (node.type === schema.nodes.image) {
        const dom = this.view.nodeDOM(pos);
        if (dom === imageDom || dom?.contains?.(imageDom)) {
          found = {node, pos};
          return false;
        }
      }
      return true;
    });
    return found;
  }

  deleteImageAt(pos, expectedNode = null) {
    if (!this.view || !this.loaded || this.readOnly || this.composing) return false;
    const {state} = this.view;
    const node = state.doc.nodeAt(pos);
    if (!node || node.type !== schema.nodes.image) return false;
    if (expectedNode && !node.eq(expectedNode)) return false;
    if (!this.onBeforeInput(this.currentSource(), {type: 'deleteImage'})) return false;
    const tr = closeHistory(state.tr.delete(pos, pos + node.nodeSize)).scrollIntoView();
    this.view.dispatch(tr);
    this.flush();
    return true;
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
          && (cell.textContent.replace(/\u200b/g, '').trim() || cell.querySelector('img:not(.ProseMirror-separator)')),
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
    this._cancelPendingFocusScroll();
    this.headingContinuation = null;
    if (this.view?.input) this.view.input.compositionEndedAt = 0;
    if (!reset && this.loaded && this.source === source && this.session === session && this.path === path) {
      this.onOutline?.();
      return;
    }
    this.codeViewer?.dismiss();
    this.imageMenu?.close();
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
    this.view?.domObserver?.flush?.();
    this._syncCodeLanguages();
    const value = this.getValue();
    if (value === this.normalized) return;
    this.normalized = value;
    this.source = (this.bom ? '\uFEFF' : '') + value;
    this.onInput(this.source);
    this.onOutline?.();
  }

  currentSource() {
    this._syncCodeLanguages();
    const value = this.getValue();
    return value === this.normalized ? this.source : (this.bom ? '\uFEFF' : '') + value;
  }

  setReadOnly(value) {
    value = !!value;
    if (value) {
      this.tableDialog?.finish();
      this.imageMenu?.close();
    }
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
    this._cancelPendingFocusScroll();
    const heading = this.headings().find(h => h.id === id);
    heading?.element.scrollIntoView({block: 'start'});
    return !!heading;
  }

  focusAnchor(hash) {
    this._cancelPendingFocusScroll();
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
    this._cancelPendingFocusScroll();
    this.imageGeneration++;
    this.codeViewer?.dismiss();
    this.imageMenu?.close();
    this.tableDialog?.finish();
    this.tableActions?.reset();
    this.loaded = false;
    this.assetBase = '';
    this._setValue('', true);
    this.source = '';
    this.normalized = this.getValue();
  }
}
