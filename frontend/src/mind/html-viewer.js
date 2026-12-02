// Bundled directly into the exported page. All dependencies are passed by the exporter.
export function openMindViewer({root, collapsed, scale}, layoutTree, edgePath) {
  const folds = new Set(collapsed);
  const sheet = document.getElementById('sheet');
  const scene = sheet.querySelector('.scene');
  const edges = scene.querySelector('svg');
  const nodes = document.getElementById('nodes');
  const menu = document.getElementById('menu');
  let focused = null;
  let visible = new Map();
  let origin = null;

  function render() {
    const branch = focused || root;
    const layout = layoutTree(branch, folds, (_label, _depth, node) => node, {rootGap: branch.rootGap});
    const cards = document.createDocumentFragment();
    const paths = document.createDocumentFragment();
    visible = new Map();
    for (const {node, x, y, hiddenCount} of layout.positions) {
      const card = document.createElement('div');
      card.className = 'mind-node ' + node.appearance;
      card.dataset.id = node.id;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-haspopup', 'menu');
      card.textContent = node.label || '空节点';
      if (node.tint) {
        card.classList.add('colored');
        card.style.setProperty('--node-color-background', node.tint);
      }
      Object.assign(card.style, {left: x + 'px', top: y + 'px', width: node.width + 'px', minHeight: node.height + 'px'});
      if (node.children.length) card.setAttribute('aria-expanded', String(!folds.has(node.id)));
      if (hiddenCount) {
        const badge = document.createElement('span');
        badge.className = 'node-fold-count';
        badge.textContent = String(hiddenCount);
        card.append(badge);
      }
      visible.set(node.id, {card, node});
      cards.append(card);
    }
    for (const {from, to, color} of layout.edges) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', edgePath(from.x + from.width, from.y + from.height / 2, to.x, to.y + to.height / 2));
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color || '#7c808d');
      path.setAttribute('stroke-width', '1.85');
      paths.append(path);
    }
    nodes.replaceChildren(cards);
    edges.replaceChildren(paths);
    scene.style.transform = 'scale(' + scale + ')';
    // Leave room for the shadow, fold badge and keyboard focus ring.
    scene.style.left = scene.style.top = '5px';
    sheet.style.width = Math.ceil(layout.width * scale + 10) + 'px';
    sheet.style.height = Math.ceil(layout.height * scale + 10) + 'px';
  }

  function showMenu(card, x, y) {
    menu.hidden = true;
    const node = visible.get(card?.dataset.id)?.node;
    if (!node && !focused) return;
    origin = card || visible.get(focused.id)?.card;
    menu.replaceChildren();
    function action(label, change) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'menuitem');
      button.textContent = label;
      button.onclick = () => {
        const id = origin?.dataset.id;
        menu.hidden = true;
        change();
        render();
        visible.get(id)?.card.focus();
      };
      menu.append(button);
    }
    if (node?.children.length) {
      action(folds.has(node.id) ? '展开子节点' : '折叠子节点', () => {
        if (!folds.delete(node.id)) folds.add(node.id);
      });
      if (node.children.some(child => child.children.length)) {
        action('折叠二级节点', () => {
          folds.delete(node.id);
          for (const child of node.children) if (child.children.length) folds.add(child.id);
        });
      }
    }
    action(!node || node === focused ? '退出聚焦模式' : '聚焦模式', () => {
      focused = node && node !== focused ? node : null;
    });
    menu.hidden = false;
    menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth)) + 'px';
    menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight)) + 'px';
    menu.firstElementChild.focus({preventScroll: true});
  }
  document.addEventListener('contextmenu', event => {
    event.preventDefault();
    showMenu(event.target.closest('.mind-node'), event.clientX, event.clientY);
  });
  nodes.addEventListener('click', event => {
    const card = event.target.closest('.mind-node');
    if (!card) return;
    showMenu(card, event.clientX, event.clientY);
  });
  nodes.addEventListener('keydown', event => {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    const rect = event.target.getBoundingClientRect();
    showMenu(event.target, rect.left, rect.bottom);
  });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      menu.hidden = true;
      origin?.focus({preventScroll: true});
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const buttons = [...menu.children];
      const step = event.key === 'ArrowDown' ? 1 : -1;
      buttons[(buttons.indexOf(event.target) + step + buttons.length) % buttons.length].focus();
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target)) menu.hidden = true;
  });
  menu.addEventListener('focusout', event => {
    if (!menu.contains(event.relatedTarget)) menu.hidden = true;
  });
  window.addEventListener('scroll', () => { menu.hidden = true; });
  window.addEventListener('resize', () => { menu.hidden = true; });
  render();
}
