try {
  const path = '源/笔记.md';
  const file = window.__fileDragFixture.documents.get(path);
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  file.source = '~~~mermaid\ngraph LR\nA --> C\nB --> C\n~~~\n';
  await openDocument(path);
  const block = () => markdown.editable.querySelector('[data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for (let i = 0; i < 60 && !block(); i++) await settle();
  block().click();
  const viewer = document.querySelector('.markdown-code-viewer');
  const node = id => viewer.querySelector('[data-kind="node"][data-id="' + id + '"]');
  node('B').dispatchEvent(new MouseEvent('click', {bubbles:true}));
  for (const horizontal of [true, false]) {
    if (!horizontal) {
      viewer.querySelector('.markdown-flow-direction').click();
      await settle();
    }
    const original = markdown.currentSource();
    const hit = node('B');
    hit.setPointerCapture = () => {};
    const pointer = (type, x, y) => hit.dispatchEvent(new PointerEvent(type, {
      clientX:x, clientY:y, pointerId:3, isPrimary:true, bubbles:true
    }));
    const start = hit.getBoundingClientRect();
    const x = start.left + start.width / 2, y = start.top + start.height / 2;
    const anchor = node('A').getBoundingClientRect();
    const endX = horizontal ? anchor.left + anchor.width / 2 : anchor.right + 7;
    const endY = horizontal ? anchor.bottom + 7 : anchor.top + anchor.height / 2;
    pointer('pointerdown', x, y);
    pointer('pointermove', endX, endY);
    check(document.elementFromPoint(endX,endY)?.dataset.anchor === 'A', '插入线应能接收拖放');
    check(!viewer.querySelector('[data-anchor="C"]'), '已连线节点不能作为排序落点');
    pointer('pointercancel', endX, endY);
    check(!viewer.querySelector('[data-anchor]') && markdown.currentSource() === original, '取消拖放应清理插入线并保留原文');
    pointer('pointerdown', x, y);
    pointer('pointermove', endX, endY);
    pointer('pointerup', endX, endY);
    await settle();
    await state.queue.drain();
    check(file.source.includes('%% openmind-after B A') && !file.source.includes('B --> A'), '拖到插入线只应更新位置');
    const trigger = viewer.querySelector('.markdown-flow-position [aria-haspopup=listbox]');
    const menu = viewer.querySelector('.markdown-flow-position [role=listbox]');
    check(menu.hidden && trigger.textContent.includes('A'), '收起时应显示当前排序');
    trigger.click();
    check(!menu.hidden && document.activeElement.value === 'A', '展开应聚焦当前选项');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    check(menu.hidden && !viewer.hidden && document.activeElement === trigger, 'Esc 应仅收起位置菜单');
    trigger.click();
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowLeft', bubbles:true}));
    check(document.activeElement.value === '', '方向键应选择自动布局');
    document.activeElement.click();
    await settle();
    await state.queue.drain();
    check(markdown.currentSource() === original, '自动布局应恢复原文');
  }
  const start = node('B'), target = node('A').getBoundingClientRect();
  start.setPointerCapture = () => {};
  const box = start.getBoundingClientRect();
  for (const [type,x,y] of [
    ['pointerdown',box.left+box.width/2,box.top+box.height/2],
    ['pointermove',target.left+target.width/2,target.top+target.height/2],
    ['pointerup',target.left+target.width/2,target.top+target.height/2]
  ]) start.dispatchEvent(new PointerEvent(type,{clientX:x,clientY:y,pointerId:4,isPrimary:true,bubbles:true}));
  await settle();
  await state.queue.drain();
  check(file.source.includes('B --> A') && !file.source.includes('openmind-after'), '放到节点本体应建立连线');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 横向和纵向流程图拖动排序、侧栏和自动布局'});
} catch (error) {
  window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message});
}
