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
  const group = document.createElement('section');
  group.className = 'markdown-flow-position';
  const title = document.createElement('h2');
  title.textContent = '节点位置';
  const choices = document.createElement('div');
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', '节点位置');
  group.append(title, choices);
  const horizontal = ['LR', 'RL'].includes(diagram.direction);
  const current = positions.after.get(item.id) || '';
  function addChoice(id, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = id;
    button.textContent = label;
    button.disabled = readOnly;
    button.setAttribute('aria-pressed', String(current === id));
    button.addEventListener('click', () => {
      if (current !== id) onEdit(source => setPosition(source, item.id, id));
    });
    choices.append(button);
  }
  addChoice('', '自动布局');
  for (const anchor of diagram.nodes) {
    if (positions.canPlace(item.id, anchor.id)) {
      addChoice(anchor.id, '排在 ' + anchor.label + (horizontal ? ' 下方' : ' 右侧'));
    }
  }
  choices.addEventListener('keydown', event => {
    const step = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-1, ArrowDown:1}[event.key];
    if (!step) return;
    event.preventDefault();
    const buttons = [...choices.children];
    buttons[(buttons.indexOf(event.target) + step + buttons.length) % buttons.length].focus();
  });
  return group;
}

export function positionDropSlots(overlay, diagram, id) {
  const group = document.createElementNS(overlay.namespaceURI, 'g');
  group.classList.add('markdown-position-slots');
  const horizontal = ['LR', 'RL'].includes(diagram.direction);
  const inverse = overlay.getScreenCTM().inverse();
  for (const hit of overlay.querySelectorAll('[data-kind="node"]')) {
    if (!diagram.positions.canPlace(id, hit.dataset.id)) continue;
    const box = hit.getBoundingClientRect();
    const offset = 7;
    const start = new DOMPoint(horizontal ? box.left : box.right + offset,
      horizontal ? box.bottom + offset : box.top).matrixTransform(inverse);
    const end = new DOMPoint(horizontal ? box.right : box.right + offset,
      horizontal ? box.bottom + offset : box.bottom).matrixTransform(inverse);
    const line = document.createElementNS(overlay.namespaceURI, 'line');
    for (const [key, value] of Object.entries({x1:start.x,y1:start.y,x2:end.x,y2:end.y})) {
      line.setAttribute(key, value);
    }
    group.append(line);
    const target = line.cloneNode();
    target.dataset.anchor = hit.dataset.id;
    group.append(target);
  }
  overlay.prepend(group);
  return group;
}
