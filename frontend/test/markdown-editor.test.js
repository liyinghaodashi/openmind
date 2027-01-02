import test from 'node:test';
import assert from 'node:assert/strict';
import {MarkdownEditor} from '../src/markdown/markdown-editor.js';

class Element {
  constructor() {
    this.listeners = new Map();
    this.captureListeners = new Map();
    this.attributes = new Map();
    this.scrollTop = 40;
    this.scrollLeft = 0;
  }
  addEventListener(name, fn, capture = false) {
    const map = capture ? this.captureListeners : this.listeners;
    const entries = map.get(name) || [];
    entries.push(fn);
    map.set(name, entries);
  }
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  querySelectorAll() { return []; }
  emit(name, event = {}) {
    for (const fn of this.captureListeners.get(name) || []) fn(event);
    for (const fn of this.listeners.get(name) || []) fn(event);
  }
}

async function setup() {
  globalThis.window = {getSelection: () => null};
  const container = new Element();
  const editable = new Element();
  const writes = [];
  const composition = [];
  let props;
  const view = {
    dom: editable,
    state: null,
    focused: false,
    hasFocus() { return this.focused; },
    setProps(next) { props = {...props, ...next}; },
    updateState(next) { this.state = next; },
    dispatch(tr) { props.dispatchTransaction(tr); },
    focus() { this.focused = true; },
  };
  const adapter = new MarkdownEditor({
    container,
    onInput: value => writes.push(value),
    onComposition: value => composition.push(value),
    onBeforeInput: () => true,
    createView(_container, initialProps) {
      props = initialProps;
      view.state = initialProps.state;
      return view;
    },
  });
  await adapter.ready;
  return {adapter, container, editable, writes, composition, view, getProps: () => props};
}

test('loading and switching documents never autosaves a normalized projection', async () => {
  const {adapter, writes, editable} = await setup();
  const source = '\uFEFF# 中文\r\n\r\n';
  adapter.load(source, {session: 's1', path: '笔记.md', reset: true});
  adapter.setReadOnly(false);
  adapter.flush();
  assert.deepEqual(writes, []);
  assert.equal(adapter.currentSource(), source);
  assert.equal(editable.scrollTop, 0);
  adapter.load('# B', {session: 's2', path: '目录/B.md', reset: true});
  adapter.flush();
  assert.deepEqual(writes, []);
  assert.equal(adapter.assetBase, '/document-assets/s2/%E7%9B%AE%E5%BD%95/');
  assert.equal(adapter.currentSource(), '# B');
});

test('IME commits once, each following input is preserved, and readonly blocks mutations', async () => {
  const {adapter, writes, composition, view, getProps} = await setup();
  adapter.load('\uFEFF# A\n', {session: 's', path: 'a.md'});
  adapter.setReadOnly(false);
  const domEvents = getProps().handleDOMEvents;

  domEvents.compositionstart(view);
  view.dispatch(view.state.tr.insertText('中', view.state.doc.content.size - 1));
  assert.deepEqual(writes, []);

  view.dispatch(view.state.tr.insertText('文', view.state.doc.content.size - 1));
  domEvents.compositionend(view);
  await new Promise(resolve => queueMicrotask(resolve));
  assert.deepEqual(composition, [true, false]);
  assert.deepEqual(writes, ['\uFEFF# A中文\n']);

  for (const ch of ['a', 'b', 'c']) {
    view.dispatch(view.state.tr.insertText(ch, view.state.doc.content.size - 1));
  }
  assert.equal(writes.length, 4);
  assert.equal(writes.at(-1), '\uFEFF# A中文abc\n');

  adapter.setReadOnly(true);
  view.dispatch(view.state.tr.insertText('!', view.state.doc.content.size - 1));
  assert.equal(writes.length, 4);
  assert.equal(adapter.currentSource(), '\uFEFF# A中文abc\n');
});

test('readonly and browser format* beforeinput events are blocked', async () => {
  const {adapter, view, getProps} = await setup();
  const domEvents = getProps().handleDOMEvents;
  let prevented = 0;
  domEvents.beforeinput(view, {inputType: 'insertText', preventDefault: () => prevented++});
  assert.equal(prevented, 1);

  adapter.setReadOnly(false);
  domEvents.beforeinput(view, {inputType: 'formatBold', preventDefault: () => prevented++});
  assert.equal(prevented, 2);
});

test('workbench draft events on container do not trigger Markdown serialization or composition', async () => {
  const {adapter, container, composition} = await setup();
  adapter.load('# A\n', {session: 's', path: 'a.md'});
  adapter.setReadOnly(false);
  let reads = 0;
  const orig = adapter.getValue.bind(adapter);
  adapter.getValue = () => { reads++; return orig(); };
  container.emit('compositionstart');
  container.emit('input');
  container.emit('compositionend');
  assert.equal(reads, 0);
  assert.deepEqual(composition, []);
});

test('first mousedown focus on a scrolled unfocused document preserves scroll position', async () => {
  const {adapter, editable, view} = await setup();
  adapter.load('# 标题1\n\n内容\n\n## 标题2\n', {session: 's1', path: 'doc.md', reset: true});
  adapter.setReadOnly(false);
  assert.equal(editable.scrollTop, 0);

  // User scrolls down while editor is still unfocused (focus is on file tree)
  editable.scrollTop = 640;
  editable.scrollLeft = 12;

  // Simulate WebKit draining microtasks between capture and bubble listeners
  for (const fn of editable.captureListeners.get('mousedown') || []) fn({button: 0});
  await new Promise(resolve => queueMicrotask(resolve));
  view.focused = true;
  editable.scrollTop = 0;
  editable.scrollLeft = 0;
  editable.emit('focus');
  assert.equal(editable.scrollTop, 640);
  assert.equal(editable.scrollLeft, 12);

  // Even if WebKit resets scroll again during selection sync before bubble/macrotask
  editable.scrollTop = 0;
  for (const fn of editable.listeners.get('mousedown') || []) fn({button: 0});
  assert.equal(editable.scrollTop, 640);

  editable.scrollTop = 0;
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(editable.scrollTop, 640);
  assert.equal(editable.scrollLeft, 12);

  // Loading a new document cancels any pending focus scroll restoration
  view.focused = false;
  editable.scrollTop = 500;
  for (const fn of editable.captureListeners.get('mousedown') || []) fn({button: 0});
  view.focused = true;
  editable.emit('focus');
  adapter.load('# 新文档\n', {session: 's2', path: 'new.md', reset: true});
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(editable.scrollTop, 0);
});
