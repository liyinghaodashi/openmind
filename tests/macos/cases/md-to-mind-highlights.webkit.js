try {
  const md = '源/笔记.md', mind = '源/子/想法.mind.md';
  const source = ['~~~sql', 'SELECT count(*) FROM notes WHERE id > 42;', '~~~', '', '~~~mermaid', 'graph TD', 'A --> B', '~~~'].join('\n');
  window.__fileDragFixture.documents.get(md).source = source;
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const registered = () => [...CSS.highlights].filter(([key]) => key.startsWith('md-'))
    .reduce((sum, [, highlight]) => sum + highlight.size, 0);
  const other = new Highlight();
  CSS.highlights.set('independent-highlight', other);

  await openDocument(md);
  await settle();
  const originalCount = registered();
  if (!originalCount) throw new Error('正文未创建高亮');
  const expandButton = () => markdown.editable.querySelector('[data-mermaid-preview="ready"] [data-type="code-block-close-marker"]')?.shadowRoot?.querySelector('button');
  for(let i=0;i<60&&!expandButton();i++)await settle();
  expandButton().click();
  await settle();
  const viewer = document.querySelector('.markdown-code-viewer');
  if (viewer.hidden || !viewer.querySelector('.markdown-mermaid-expanded image')?.getBBox().width)
    throw new Error('Mermaid 代码块未放大');
  if (registered()) throw new Error('工作台打开后残留正文高亮');
  viewer.querySelector('[aria-label^="收起代码块"]').click();
  await settle();
  if (registered() !== originalCount) throw new Error('收起工作台后未恢复正文高亮');
  expandButton().click();

  await openDocument(mind);
  await settle();
  if (registered()) throw new Error('切换后残留 ' + registered() + ' 个 MD 高亮范围');
  if (CSS.highlights.get('independent-highlight') !== other) throw new Error('其他高亮受到影响');

  await openDocument(md);
  await settle();
  if (registered() !== originalCount || markdown.currentSource() !== source)
    throw new Error('返回 MD 后高亮数量或正文错误');
  await toggleSource(true);
  await settle();
  if (registered()) throw new Error('原文模式残留正文高亮');
  await toggleSource(false);
  await settle();
  if (registered() !== originalCount) throw new Error('从原文返回时未恢复高亮');
  window.webkit.messageHandlers.result.postMessage({passed: true, message: 'PASS: MD / mind / 原文高亮生命周期'});
} catch (error) {
  window.webkit.messageHandlers.result.postMessage({passed: false, message: error.message});
}
