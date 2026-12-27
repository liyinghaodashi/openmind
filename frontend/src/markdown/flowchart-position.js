import {createDiagramPicker} from './mermaid-type-picker.js';

const marker = /^\s*%% openmind-(before|after) (\S+) (\S+)\s*$/;

function readPair(line) {
  const match = marker.exec(line);
  if (!match) return;
  try { return {side:match[1], id:decodeURIComponent(match[2]), anchor:decodeURIComponent(match[3])}; } catch { return; }
}

function readArrangement(line) {
  const match = /^\s*%% openmind-arrange (\S+) (LR|TB)\s*$/.exec(line);
  if (!match) return;
  try { return {id:decodeURIComponent(match[1]), direction:match[2]}; } catch { return; }
}

export function setArrangement(source, id, direction) {
  const lines = source.split('\n').filter(line => readArrangement(line)?.id !== id);
  if (direction) {
    const index = lines.at(-1) === '' ? lines.length - 1 : lines.length;
    lines.splice(index, 0, '%% openmind-arrange ' + encodeURIComponent(id) + ' ' + direction);
  }
  return lines.join('\n');
}

export function arrangementControl(diagram, item, onEdit, readOnly) {
  const section = document.createElement('section');
  section.className = 'markdown-flow-position';
  const title = document.createElement('h2');
  title.textContent = '分区内排列';
  const row = document.createElement('div');
  row.className = 'markdown-block-directions markdown-section-arrangement';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', title.textContent);
  const current = diagram.positions.arrangements.get(item.id) ?? '';
  for (const [value, label] of [['', '自动'], ['LR', '左右排列'], ['TB', '上下排列']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = value;
    button.textContent = label;
    button.disabled = readOnly;
    button.setAttribute('aria-pressed', String(value === current));
    button.addEventListener('click', () => {
      if (value !== current) onEdit(source => setArrangement(source, item.id, value));
    });
    row.append(button);
  }
  row.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const buttons = [...row.children], step = event.key === 'ArrowRight' ? 1 : -1;
    buttons[(buttons.indexOf(event.target) + step + buttons.length) % buttons.length].focus();
  });
  section.append(title, row);
  return section;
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
    if (removed.has(readArrangement(line)?.id)) return false;
    const pair = readPair(line);
    return !pair || !(removed.has(pair.id) || removed.has(pair.anchor));
  }).join('\n');
}

export function flowchartPositions(source, model) {
  const parents = new Map(), arrangements = new Map();
  const lines = source.split('\n');
  for (const line of lines) {
    const entry = readArrangement(line);
    if (entry && model.subgraphLookup.has(entry.id)) arrangements.set(entry.id, entry.direction);
  }
  for (const group of model.subgraphs) {
    for (const id of group.nodes) parents.set(id, group.id);
  }
  function layoutDirection(id) {
    const seen = new Set();
    while (parents.has(id) && !seen.has(id)) {
      seen.add(id);
      id = parents.get(id);
      const direction = arrangements.get(id) ?? model.subgraphLookup.get(id)?.dir;
      if (direction) return direction;
    }
    return model.direction;
  }
  const roots = new Set([...model.nodes.keys()].filter(id => !parents.has(id) && !model.subgraphLookup.has(id)));
  const after = new Map(), next = new Map();
  const neighbors = new Map([...roots, ...model.subgraphLookup.keys()].map(id => [id, new Set()]));
  function ancestors(id) {
    const chain = new Set();
    while (id !== undefined && !chain.has(id)) {
      chain.add(id);
      id = parents.get(id);
    }
    return [...chain].reverse();
  }
  for (const edge of model.edges) {
    const from = ancestors(edge.start), to = ancestors(edge.end);
    const index = from.findIndex((id, i) => id !== to[i]);
    if (index < 0 || index >= to.length) continue;
    neighbors.get(from[index])?.add(to[index]);
    neighbors.get(to[index])?.add(from[index]);
  }
  const placements = new Map();
  function canPlace(id, anchor, side) {
    if (model.subgraphLookup.has(id)) {
      if (!model.subgraphLookup.has(anchor) || parents.get(id) !== parents.get(anchor)) return false;
    } else if (!roots.has(id) || !roots.has(anchor)) return false;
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
  for (const line of lines) {
    const pair = readPair(line);
    if (!pair || placements.has(pair.id) || !canPlace(pair.id, pair.anchor, pair.side)) continue;
    const {id, anchor, side} = pair;
    const [earlier, later] = side === 'before' ? [id, anchor] : [anchor, id];
    placements.set(id, pair);
    after.set(later, earlier);
    next.set(earlier, later);
  }
  return {roots, after, arrangements, placements, canPlace, layoutDirection};
}

const graphemes = new Intl.Segmenter('zh', {granularity:'grapheme'});

export function compactNodeLabel(label) {
  const chars = Array.from(graphemes.segment(label), part => part.segment);
  return chars.length > 10 ? chars[0] + chars[1] + '...' + chars.at(-1) : label;
}

export function positionControl(diagram, item, onEdit, readOnly) {
  const {positions} = diagram;
  const section = item.kind === 'group';
  if (!positions || (!section && !positions.roots.has(item.id))) return;
  const group = document.createElement('section');
  group.className = 'markdown-flow-position';
  const title = document.createElement('h2');
  title.textContent = section ? '分区位置' : '节点位置';
  const horizontal = ['LR', 'RL'].includes(positions.layoutDirection(item.id));
  const placement = positions.placements.get(item.id);
  const current = placement ? placement.side + ':' + placement.anchor : '';
  const choices = [{value:'', label:'自动布局'}];
  for (const anchor of section ? diagram.groups : diagram.nodes) {
    const nodeLabel = compactNodeLabel(anchor.label);
    for (const side of ['before', 'after']) {
      if (!positions.canPlace(item.id, anchor.id, side)) continue;
      const suffix = side === 'before' ? (horizontal ? '上方' : '左侧') : (horizontal ? '下方' : '右侧');
      choices.push({
        value:side + ':' + anchor.id, anchor:anchor.id, side,
        label:'排在 ' + nodeLabel + ' ' + suffix,
        title:nodeLabel === anchor.label ? undefined : '排在 ' + anchor.label + ' ' + suffix
      });
    }
  }
  const picker = createDiagramPicker(title.textContent, 'mermaid-position-options', choices, value => {
    if (current === value) return;
    const choice = choices.find(option => option.value === value);
    onEdit(source => setPosition(source, item.id, choice.anchor, choice.side));
  });
  picker.setValue(current);
  picker.trigger.disabled = readOnly;
  group.append(title, picker.element);
  return group;
}
