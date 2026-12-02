try {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const snapshot = await call('OpenDocument', '颜色.mind.md');
  const danger = '</script><img src=x onerror="window.injected=true">';
  const node = (id, label, level, children = []) => ({id, label, level, kind: 'heading', children});
  snapshot.root.children = [
    {...node('a', '主节点', 1, [node('b', '分支', 2, [node('c', danger, 3)])]), color: '#3B82F6'},
    node('d', '独立节点', 1)
  ];
  applySnapshot(snapshot, {resetView: true});
  map.collapsed.add('a');
  map.setRoot(map.root);
  map.scale = .8;
  let savedName, html;
  native.SaveHTML = async (name, content) => { savedName = name; html = content; return true; };
  map.canvas.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
  assert(!map.exportHtmlButton.hidden && map.exportPngButton.nextElementSibling === map.exportHtmlButton, 'HTML 菜单位置');
  map.exportHtmlButton.click();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert(savedName === '颜色.html' && html, '保存入口');
  const frame = document.createElement('iframe');
  const loaded = new Promise(resolve => { frame.onload = resolve; });
  frame.srcdoc = html;
  document.body.append(frame);
  await loaded;
  const doc = frame.contentDocument;
  const card = id => doc.querySelector('[data-id="' + id + '"]');
  const buttons = () => [...doc.querySelectorAll('#menu button')];
  const action = (id, label) => {
    (id ? card(id) : doc.body).dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
    const button = buttons().find(button => button.textContent === label);
    assert(button && !doc.getElementById('menu').hidden, '缺少 ' + label);
    button.click();
  };
  assert(doc.title === '颜色' && card('d') && !card('b') && card('a').querySelector('.node-fold-count').textContent === '2', '初始折叠及多根布局');
  assert(doc.querySelector('.scene').style.transform === 'scale(0.8)', '保留画布缩放');
  const ring = id => doc.defaultView.getComputedStyle(card(id), '::after').opacity;
  card('d').click();
  assert(ring('d') === '1', '点击节点显示选中框');
  card('a').click();
  assert(ring('a') === '1' && ring('d') === '0' && !doc.getElementById('menu').hidden, '选中框切换且菜单可用');
  assert(buttons().map(button => button.textContent).join('/') === '展开子节点/折叠二级节点/聚焦模式', '只读操作白名单');
  const start = card('a');
  const before = start.getBoundingClientRect();
  // Synthetic pointers have no native capture session in WebKit.
  start.setPointerCapture = () => {};
  for (const [type, x, y] of [['pointerdown', 15, 10], ['pointermove', 50, 32], ['pointerup', 50, 32]]) {
    start.dispatchEvent(new PointerEvent(type, {pointerId: 3, isPrimary: true, clientX: x, clientY: y, bubbles: true}));
  }
  start.dispatchEvent(new MouseEvent('click', {bubbles: true, detail: 1}));
  const after = start.getBoundingClientRect();
  assert(after.x - before.x === 35 && after.y - before.y === 22 && doc.getElementById('menu').hidden, '拖动平移且不触发菜单');
  action('a', '折叠二级节点');
  assert(card('b') && !card('c') && doc.querySelectorAll('svg path').length === 1, '折叠二级节点的连线');
  assert(ring('a') === '1', '折叠重绘后保留选中框');
  action('b', '展开子节点');
  assert(card('c').textContent === danger && !doc.querySelector('img'), '节点显示纯文本');
  action('b', '聚焦模式');
  assert(!card('a') && !card('d') && card('b') && card('c'), '聚焦范围');
  action(null, '退出聚焦模式');
  action('a', '折叠子节点');
  assert(card('a') && card('d') && !card('b'), '退出聚焦与折叠子节点');
  card('a').dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
  assert(!doc.querySelector('textarea,input,[contenteditable],aside,[src],link'), '没有编辑器、大纲或依赖资源');
  assert(map.collapsed.size === 1 && map.collapsed.has('a') && !map.focusedId, '阅读操作与应用状态隔离');
  map.setRoot(map.root, {focusedId: 'b'});
  const scoped = createMindHtml(map, '<聚焦>');
  const data = JSON.parse(new DOMParser().parseFromString(scoped, 'text/html').getElementById('map-data').textContent);
  assert(data.root.id === 'b' && data.root.color === '#3B82F6' && !scoped.includes('独立节点'), '聚焦导出范围和继承色');
  window.webkit.messageHandlers.result.postMessage({passed: true, message: 'PASS: HTML 导出及离线只读交互'});
} catch (error) {
  window.webkit.messageHandlers.result.postMessage({passed: false, message: 'FAIL: ' + error.message + '\n' + error.stack});
}
