import {createDiagramPicker} from './mermaid-type-picker.js';

const marker = /^\s*%% openmind-(before|after) (\S+) (\S+)\s*$/;

function readPair(line) {
  const match = marker.exec(line);
  if (!match) return;
  try { return {side:match[1], id:decodeURIComponent(match[2]), anchor:decodeURIComponent(match[3])}; } catch { return; }
}

export function setPosition(source, id, anchor, side = 'after') {
  const lines = source.split('\n').filter(line => readPair(line)?.id !== id);
  if (anchor) {
    const index = lines.at(-1) === '' ? lines.length - 1 : lines.length;
    lines.splice(index, 0, '%% openmind-' + side + ' ' + encodeURIComponent(id) + ' ' + encodeURIComponent(anchor));
  }
  return lines.join('\n');
}

export function removePositions(source, removed) {
  return source.split('\n').filter(line => {
    const pair = readPair(line);
    return !pair || !(removed.has(pair.id) || removed.has(pair.anchor));
  }).join('\n');
}

export function flowchartPositions(source, model) {
  const members = new Set(model.subgraphs.flatMap(group => group.nodes));
  const roots = new Set([...model.nodes.keys()].filter(id => !members.has(id) && !model.subgraphLookup.has(id)));
  const after = new Map(), next = new Map();
  const neighbors = new Map([...roots].map(id => [id, new Set()]));
  for (const edge of model.edges) {
    neighbors.get(edge.start)?.add(edge.end);
    neighbors.get(edge.end)?.add(edge.start);
  }
  const placements = new Map();
  function canPlace(id, anchor, side) {
    if (!roots.has(id) || !roots.has(anchor)) return false;
    const current = placements.get(id);
    const oldLater = current && (current.side === 'before' ? current.anchor : id);
    const oldEarlier = current && (current.side === 'before' ? id : current.anchor);
    const predecessor = node => node === oldLater ? undefined : after.get(node);
    const successor = node => node === oldEarlier ? undefined : next.get(node);
    const [earlier, later] = side === 'before' ? [id, anchor] : [anchor, id];
    if (successor(earlier) !== undefined || predecessor(later) !== undefined) return false;
    const moving = new Set();
    for (let node = later; node !== undefined; node = successor(node)) moving.add(node);
    for (let node = earlier; node !== undefined; node = predecessor(node)) {
      if (moving.has(node) || [...neighbors.get(node)].some(other => moving.has(other))) return false;
    }
    return true;
  }
  for (const line of source.split('\n')) {
    const pair = readPair(line);
    if (!pair || placements.has(pair.id) || !canPlace(pair.id, pair.anchor, pair.side)) continue;
    const {id, anchor, side} = pair;
    const [earlier, later] = side === 'before' ? [id, anchor] : [anchor, id];
    placements.set(id, pair);
    after.set(later, earlier);
    next.set(earlier, later);
  }
  return {roots, after, placements, canPlace};
}

export function positionControl(diagram, item, onEdit, readOnly) {
  const {positions} = diagram;
  if (!positions?.roots.has(item.id)) return;
  const group = document.createElement('section');
  group.className = 'markdown-flow-position';
  const title = document.createElement('h2');
  title.textContent = '节点位置';
  const horizontal = ['LR', 'RL'].includes(diagram.direction);
  const placement = positions.placements.get(item.id);
  const current = placement ? placement.side + ':' + placement.anchor : '';
  const choices = [{value:'', label:'自动布局'}];
  for (const anchor of diagram.nodes) {
    for (const side of ['before', 'after']) {
      if (!positions.canPlace(item.id, anchor.id, side)) continue;
      const suffix = side === 'before' ? (horizontal ? '上方' : '左侧') : (horizontal ? '下方' : '右侧');
      choices.push({value:side + ':' + anchor.id, anchor:anchor.id, side, label:'排在 ' + anchor.label + ' ' + suffix});
    }
  }
  const picker = createDiagramPicker('节点位置', 'mermaid-position-options', choices, value => {
    if (current === value) return;
    const choice = choices.find(option => option.value === value);
    onEdit(source => setPosition(source, item.id, choice.anchor, choice.side));
  });
  picker.setValue(current);
  picker.trigger.disabled = readOnly;
  group.append(title, picker.element);
  return group;
}

export function positionDropSlots(overlay, diagram, id) {
  const group = document.createElementNS(overlay.namespaceURI, 'g');
  group.classList.add('markdown-position-slots');
  const horizontal = ['LR', 'RL'].includes(diagram.direction);
  const inverse = overlay.getScreenCTM().inverse();
  for (const hit of overlay.querySelectorAll('[data-kind="node"]')) {
    const box = hit.getBoundingClientRect();
    for (const side of ['before', 'after']) {
      if (!diagram.positions.canPlace(id, hit.dataset.id, side)) continue;
      const edgeX = side === 'before' ? box.left - 7 : box.right + 7;
      const edgeY = side === 'before' ? box.top - 7 : box.bottom + 7;
      const start = new DOMPoint(horizontal ? box.left : edgeX,
        horizontal ? edgeY : box.top).matrixTransform(inverse);
      const end = new DOMPoint(horizontal ? box.right : edgeX,
        horizontal ? edgeY : box.bottom).matrixTransform(inverse);
      const line = document.createElementNS(overlay.namespaceURI, 'line');
      for (const [key, value] of Object.entries({x1:start.x,y1:start.y,x2:end.x,y2:end.y})) {
        line.setAttribute(key, value);
      }
      group.append(line);
      const target = line.cloneNode();
      target.dataset.anchor = hit.dataset.id;
      target.dataset.side = side;
      group.append(target);
    }
  }
  overlay.prepend(group);
  return group;
}
