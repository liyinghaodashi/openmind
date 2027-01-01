import {fastDiff} from '../vendor/prosemirror/prosemirror.js';
import {textareaMatchRect} from '../document/document-search.js';

function mapOffset(fromText, toText, offset) {
  const diffs = fastDiff(fromText, toText);
  let fromPos = 0, toPos = 0;
  let lastFrom = 0, lastTo = 0;
  for (const [op, text] of diffs) {
    const len = text.length;
    if (op === 0) {
      if (offset <= fromPos + len) return toPos + (offset - fromPos);
      fromPos += len;
      toPos += len;
    } else if (op === -1) {
      if (offset <= fromPos + len) return toPos;
      fromPos += len;
    } else {
      toPos += len;
    }
    lastFrom = fromPos;
    lastTo = toPos;
  }
  return offset >= lastFrom ? lastTo : toPos;
}

// Build a text index of the editable DOM. List prefixes and block breaks have
// source width even when WebKit represents them only as element boundaries.
function indexBody(root, selection) {
  let text = '', anchor = 0, focus = 0;
  const runs = [];
  function boundary(node, offset) {
    if (node === selection?.anchorNode && offset === selection.anchorOffset) anchor = text.length;
    if (node === selection?.focusNode && offset === selection.focusOffset) focus = text.length;
  }
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node === selection?.anchorNode) anchor = text.length + selection.anchorOffset;
      if (node === selection?.focusNode) focus = text.length + selection.focusOffset;
      runs.push({node, start: text.length, end: text.length + node.length});
      text += node.data;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.matches('[data-type="code-block-info"],[data-type="code-block-close-marker"],[data-type="yaml-front-matter-open-marker"],[data-type="yaml-front-matter-close-marker"],.pm-html-preview,script,style')) {
      return;
    }
    const block = node.matches('p,h1,h2,h3,h4,h5,h6,li,tr,pre,blockquote,hr');
    const firstListParagraph = node.tagName === 'P'
      && node.previousElementSibling === null
      && (node.parentElement?.tagName === 'LI' || node.parentElement?.classList.contains('pm-task-body'));
    if (block && !firstListParagraph && text && !text.endsWith('\n')) text += '\n';
    if (node.matches('h1,h2,h3,h4,h5,h6')) {
      const level = Number(node.tagName.slice(1)) || 1;
      text += '#'.repeat(level) + ' ';
    } else if (node.matches('li.pm-task-item')) {
      const marker = node.parentElement?.dataset?.marker || '-';
      text += marker + (node.getAttribute('data-checked') === 'true' ? ' [x] ' : ' [ ] ');
    } else if (node.matches('li')) {
      const parent = node.parentElement;
      if (parent?.tagName === 'OL') {
        const start = Number(parent.getAttribute('start')) || 1;
        const delimiter = parent.dataset?.delimiter || '.';
        const idx = Array.prototype.indexOf.call(parent.children, node);
        text += (start + Math.max(0, idx)) + delimiter + ' ';
      } else {
        const marker = parent?.dataset?.marker || '-';
        text += marker + ' ';
      }
    } else if (node.matches('th,td')) {
      text += '| ';
    }
    const contentStart = text.length, first = runs.length;
    let offset = 0;
    boundary(node, offset);
    for (const child of node.childNodes) {
      visit(child);
      boundary(node, ++offset);
    }
    if (first === runs.length && node.matches('p,li,h1,h2,h3,h4,h5,h6,th,td')) {
      runs.push({node, start: contentStart, end: contentStart});
    }
    if (node.matches('br') && !node.classList?.contains('ProseMirror-trailingBreak')) {
      text += '\n';
    } else if (block && !text.endsWith('\n')) {
      text += '\n';
    }
    if (
      node.parentElement === root
      && node.nextElementSibling
      && !(node.tagName === 'P' && node.nextElementSibling.tagName === 'P')
      && !text.endsWith('\n\n')
    ) {
      text += '\n';
    }
  }
  visit(root);
  return {text, runs, anchor, focus};
}

export function sourceSelection(editor) {
  const selection = window.getSelection();
  if (!selection?.anchorNode || !editor.editable.contains(selection.anchorNode) || !editor.editable.contains(selection.focusNode)) {
    return null;
  }
  const body = indexBody(editor.editable, selection);
  const source = editor.currentSource().replace(/\r\n?/g, '\n');
  return {
    anchor: mapOffset(body.text, source, body.anchor),
    focus: mapOffset(body.text, source, body.focus),
  };
}

export function focusSourceHeading(editor, source, heading) {
  const body = indexBody(editor.editable, {anchorNode: heading, anchorOffset: 0});
  const offset = mapOffset(body.text, source.value, body.anchor);
  const start = offset + source.value.slice(offset).match(/^\s*/)[0].length;
  const position = source.value.lastIndexOf('\n', start - 1) + 1;
  source.focus({preventScroll: true});
  restoreSourceSelection(source, {anchor: position, focus: position}, {alignStart: true});
}

export function restoreBodySelection(editor, source, selectionStart, selectionEnd, selectionDirection) {
  const body = indexBody(editor.editable);
  const normalizedSource = source.replace(/\r\n?/g, '\n');
  function point(offset) {
    const position = mapOffset(normalizedSource, body.text, offset);
    let previous;
    for (const run of body.runs) {
      if (position < run.start) {
        if (previous && position - previous.end < run.start - position) break;
        return [run.node, 0];
      }
      if (position <= run.end) return [run.node, position - run.start];
      previous = run;
    }
    return previous ? [previous.node, previous.end - previous.start] : [editor.editable, 0];
  }
  const start = point(selectionStart);
  const end = selectionEnd === selectionStart ? start : point(selectionEnd);
  const backwards = selectionDirection === 'backward';
  editor.editable.focus({preventScroll: true});
  const focus = backwards ? start : end;
  window.getSelection().setBaseAndExtent(...(backwards ? end : start), ...focus);
  const caret = document.createRange();
  caret.setStart(...focus);
  caret.collapse(true);
  const rect = caret.getClientRects()[0] || (focus[0].nodeType === Node.ELEMENT_NODE ? focus[0] : focus[0].parentElement).getBoundingClientRect();
  revealCaret(editor.editable, rect);
}

function revealCaret(element, rect) {
  if (!rect) return;
  const view = element.getBoundingClientRect();
  if (rect.top < view.top) element.scrollTop += Math.floor(rect.top - view.top);
  else if (rect.bottom > view.bottom) element.scrollTop += Math.ceil(rect.bottom - view.bottom);
}

export function restoreSourceSelection(source, {anchor, focus}, {alignStart = false} = {}) {
  source.setSelectionRange(Math.min(anchor, focus), Math.max(anchor, focus), anchor > focus ? 'backward' : 'forward');
  if (source.scrollHeight <= source.clientHeight) return;
  if (focus === source.value.length) { source.scrollTop = source.scrollHeight; return; }
  const mirror = document.createElement('div');
  mirror.className = 'document-search-mirror';
  document.body.append(mirror);
  try {
    const rect = textareaMatchRect(source, {start: focus, end: focus + 1}, mirror)[0];
    if (alignStart && rect) source.scrollTop += rect.top - source.getBoundingClientRect().top - parseFloat(getComputedStyle(source).paddingTop);
    else revealCaret(source, rect);
  } finally {
    mirror.remove();
  }
}
