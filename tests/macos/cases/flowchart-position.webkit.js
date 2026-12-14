try {
  const path = '源/笔记.md';
  const file = window.__fileDragFixture.documents.get(path);
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  file.source = '~~~mermaid\ngraph LR\nA["刷新采集队列"]\nB["增量采集队列"] --> C["节点 3"]\nD["节点 6<br/>多行"]\n~~~\n';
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
    function checkSpacing() {
      const boxes = ['A','B','D'].map(id => {
        const hit = node(id);
        const box = hit.getBBox(), transform = hit.transform.baseVal.consolidate().matrix;
        return new DOMRect(box.x + transform.e, box.y + transform.f, box.width, box.height);
      });
      const start = horizontal ? 'top' : 'left', end = horizontal ? 'bottom' : 'right';
      boxes.sort((a,b) => a[start] - b[start]);
      for (let i = 1; i < boxes.length; i++) {
        const gap = boxes[i][start] - boxes[i-1][end];
        check(Math.abs(gap - (horizontal ? 30 : 36)) < 0.1, '同层节点边缘间距异常：' + gap);
      }
    }
    checkSpacing();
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
    check(!viewer.querySelector('.markdown-position-slots'), '拖动时应仅显示连线预览');
    pointer('pointerup', endX, endY);
    await settle();
    await state.queue.drain();
    check(markdown.currentSource() === original, '拖到节点外侧应保留原文');
    viewer.querySelector('.markdown-flow-position [aria-haspopup]').click();
    viewer.querySelector('.markdown-flow-position [value="after:A"]').click();
    await settle();
    await state.queue.drain();
    check(file.source.includes('%% openmind-after B A'), '下拉菜单应保存节点排序');
    checkSpacing();
    const trigger = viewer.querySelector('.markdown-flow-position [aria-haspopup=listbox]');
    const menu = viewer.querySelector('.markdown-flow-position [role=listbox]');
    check(menu.hidden && trigger.textContent.includes('刷新采集队列'), '收起时应显示当前排序');
    trigger.click();
    check(!menu.hidden && document.activeElement.value === 'after:A', '展开应聚焦当前选项');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    check(menu.hidden && !viewer.hidden && document.activeElement === trigger, 'Esc 应仅收起位置菜单');
    trigger.click();
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowLeft', bubbles:true}));
    check(document.activeElement.value === 'before:A', '应能从后方直接切换至前方');
    document.activeElement.click();
    await settle();
    await state.queue.drain();
    check(file.source.includes('%% openmind-before B A') && !file.source.includes('openmind-after'), '切换应替换旧排序');
    checkSpacing();
    const moved = node('B').getBoundingClientRect(), reference = node('A').getBoundingClientRect();
    check(horizontal ? moved.bottom < reference.top : moved.right < reference.left, '实际布局应位于参照节点上方或左侧');
    viewer.querySelector('.markdown-flow-position [aria-haspopup]').click();
    check(document.activeElement.textContent.includes(horizontal ? '上方' : '左侧'), '下拉菜单应回显前方选项');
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
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 流程图下拉排序、自动布局和拖动连线'});
} catch (error) {
  window.webkit.messageHandlers.result.postMessage({passed:false,message:error.message});
}
