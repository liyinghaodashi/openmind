const marker = /^\s*%% openmind-after (\S+) (\S+)\s*$/;

function readPair(line) {
  const match = marker.exec(line);
  if (!match) return;
  try { return match.slice(1).map(decodeURIComponent); } catch { return; }
}

export function setPosition(source, id, anchor) {
  const lines = source.split('\n').filter(line => readPair(line)?.[0] !== id);
  if (anchor) {
    const index = lines.at(-1) === '' ? lines.length - 1 : lines.length;
    lines.splice(index, 0, '%% openmind-after ' + encodeURIComponent(id) + ' ' + encodeURIComponent(anchor));
  }
  return lines.join('\n');
}

export function removePositions(source, removed) {
  return source.split('\n').filter(line => !readPair(line)?.some(id => removed.has(id))).join('\n');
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
  function canPlace(id, anchor) {
    if (!roots.has(id) || !roots.has(anchor) || (next.has(anchor) && next.get(anchor) !== id)) return false;
    const moving = new Set();
    for (let node = id; node !== undefined; node = next.get(node)) moving.add(node);
    for (let node = anchor; node !== undefined; node = after.get(node)) {
      if (moving.has(node) || [...neighbors.get(node)].some(other => moving.has(other))) return false;
    }
    return true;
  }
  for (const line of source.split('\n')) {
    const pair = readPair(line);
    if (!pair) continue;
    const [id, anchor] = pair;
    if (!after.has(id) && canPlace(id, anchor)) {
      after.set(id, anchor);
      next.set(anchor, id);
    }
  }
  return {roots, after, canPlace};
}

export function positionControl(diagram, item, onEdit, readOnly) {
  const {positions} = diagram;
  if (!positions?.roots.has(item.id)) return;
  const label = document.createElement('label');
  label.className = 'markdown-flow-position';
  label.append('节点位置');
  const select = document.createElement('select');
  select.append(new Option('自动布局', ''));
  const horizontal = ['LR', 'RL'].includes(diagram.direction);
  for (const anchor of diagram.nodes) {
    if (positions.canPlace(item.id, anchor.id)) {
      select.append(new Option('排在 ' + anchor.label + (horizontal ? ' 下方' : ' 右侧'), anchor.id));
    }
  }
  select.value = positions.after.get(item.id) || '';
  select.disabled = readOnly;
  select.addEventListener('change', () => onEdit(source => setPosition(source, item.id, select.value)));
  label.append(select);
  return label;
}
