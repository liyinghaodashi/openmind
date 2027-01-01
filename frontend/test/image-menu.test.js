import test from 'node:test';
import assert from 'node:assert/strict';
import {EditorState, history, undo} from '../src/vendor/prosemirror/prosemirror.js';
import {parseMarkdown, serializeMarkdown} from '../src/markdown/pm-markdown.js';
import {bindImageContextMenu} from '../src/markdown/image-menu.js';

function createFakeDom() {
  const listeners = new Map();
  let activeElement = null;

  class Element {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.className = '';
      this.dataset = {};
      this.style = {};
      this.attributes = new Map();
      this.children = [];
      this.parent = null;
      this.hidden = false;
      this.textContent = '';
      this.isConnected = true;
      this.listeners = new Map();
    }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    append(...nodes) {
      for (const node of nodes) {
        node.parent = this;
        this.children.push(node);
      }
    }
    addEventListener(type, fn) {
      const list = this.listeners.get(type) || [];
      list.push(fn);
      this.listeners.set(type, list);
    }
    dispatchEvent(event) {
      event.target ??= this;
      event.preventDefault ??= () => { event.defaultPrevented = true; };
      event.stopPropagation ??= () => { event.stopped = true; };
      for (const fn of this.listeners.get(event.type) || []) fn(event);
    }
    focus() { activeElement = this; }
    getBoundingClientRect() { return {width: 160, height: 76, left: 0, top: 0}; }
    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parent;
      }
      return false;
    }
    matches(selector) {
      return selector.split(',').some(part => {
        const s = part.trim();
        if (s === '.pm-image') return this.className.split(/\s+/).includes('pm-image');
        if (s === 'img') return this.tagName === 'IMG';
        if (s === '.pm-html-block img' || s === '.pm-html-inline img') {
          if (this.tagName !== 'IMG') return false;
          const cls = s.startsWith('.pm-html-block') ? 'pm-html-block' : 'pm-html-inline';
          let p = this.parent;
          while (p) {
            if (p.className.split(/\s+/).includes(cls)) return true;
            p = p.parent;
          }
        }
        return false;
      });
    }
    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parent;
      }
      return null;
    }
    querySelector(selector) {
      for (const child of this.children) {
        if (child.matches(selector)) return child;
        const nested = child.querySelector(selector);
        if (nested) return nested;
      }
      return null;
    }
  }

  const body = new Element('body');
  const doc = {
    body,
    get activeElement() { return activeElement; },
    createElement(tag) {
      const el = new Element(tag);
      if (tag === 'canvas') {
        el.getContext = () => ({drawImage() {}});
        el.toDataURL = () => 'data:image/png;base64,ZmFrZQ==';
      }
      return el;
    },
    addEventListener(type, fn) {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    },
    dispatchEvent(event) {
      for (const fn of listeners.get(event.type) || []) fn(event);
    },
  };
  const win = {
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener() {},
  };
  return {Element, doc, win};
}

test('Markdown 图片右键菜单支持复制图片、删除图片及撤销，并遵守只读限制', async () => {
  const {doc, win} = createFakeDom();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const source = '前文\n\n![图片](data:image/avif;base64,AAAA)\n\n后文\n';
    let state = EditorState.create({doc: parseMarkdown(source), plugins: [history()]});

    const container = doc.createElement('div');
    const wrapper = doc.createElement('span');
    wrapper.className = 'pm-image';
    const img = doc.createElement('img');
    img.complete = true;
    img.naturalWidth = 100;
    img.naturalHeight = 50;
    wrapper.append(img);
    container.append(wrapper);
    doc.body.append(container);

    let imageNodeInfo = null;
    state.doc.descendants((node, pos) => {
      if (node.type.name === 'image') imageNodeInfo = {node, pos};
    });
    assert.ok(imageNodeInfo);

    let focused = 0;
    const copied = [];
    const notices = [];
    const errors = [];

    const editor = {
      container,
      editable: container,
      loaded: true,
      readOnly: false,
      composing: false,
      focus() { focused++; },
      _findImagePos(el) { return el === wrapper ? imageNodeInfo : null; },
      deleteImageAt(pos, expectedNode) {
        const node = state.doc.nodeAt(pos);
        if (!node || !node.eq(expectedNode)) return false;
        state = state.apply(state.tr.delete(pos, pos + node.nodeSize));
        return true;
      },
    };

    const {menu} = bindImageContextMenu(editor, {
      copyImage: async dataURL => { copied.push(dataURL); },
      onNotice: msg => notices.push(msg),
      onError: err => errors.push(err),
    });

    const [copyBtn, deleteBtn] = menu.children;
    assert.equal(menu.hidden, true);

    // Right-click on image opens menu with both copy and delete
    container.dispatchEvent({type: 'contextmenu', target: img, clientX: 200, clientY: 150});
    assert.equal(menu.hidden, false);
    assert.equal(copyBtn.hidden, false);
    assert.equal(deleteBtn.hidden, false);
    assert.equal(menu.style.left, '200px');
    assert.equal(menu.style.top, '150px');

    // Click copy
    copyBtn.dispatchEvent({type: 'click'});
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(menu.hidden, true);
    assert.deepEqual(copied, ['data:image/png;base64,ZmFrZQ==']);
    assert.deepEqual(notices, ['已复制图片']);
    assert.equal(errors.length, 0);
    assert.ok(focused > 0);

    // Read-only mode hides delete button
    editor.readOnly = true;
    container.dispatchEvent({type: 'contextmenu', target: img, clientX: 100, clientY: 100});
    assert.equal(menu.hidden, false);
    assert.equal(deleteBtn.hidden, true);

    // Escape closes menu
    menu.dispatchEvent({type: 'keydown', key: 'Escape'});
    assert.equal(menu.hidden, true);

    // Click delete removes image and supports undo
    editor.readOnly = false;
    container.dispatchEvent({type: 'contextmenu', target: img, clientX: 100, clientY: 100});
    assert.equal(deleteBtn.hidden, false);
    deleteBtn.dispatchEvent({type: 'click'});
    assert.equal(menu.hidden, true);
    assert.ok(!serializeMarkdown(state.doc).includes('data:image/avif'));

    // Undo restores image
    undo(state, tr => { state = state.apply(tr); });
    assert.equal(serializeMarkdown(state.doc), source);
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});
