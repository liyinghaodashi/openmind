export function bindSourceLines(editor, lines) {
  const body = editor.parentElement;
  let previous, wrapped;

  function syncScroll() {
    if (!lines.hidden) lines.scrollTop = editor.scrollTop;
  }

  function refresh() {
    if (lines.hidden || !editor.clientWidth) return;
    const value = editor.value;
    const wrap = document.body.classList.contains('markdown-mode');
    if (value !== previous || wrap !== wrapped) {
      previous = value;
      wrapped = wrap;
      const rows = value.split('\n');
      body.style.setProperty('--source-gutter', (String(rows.length).length + 4) + 'ch');
      if (wrap) {
        // Mirror soft wrapping without adding numbers to editable or copied text.
        if (lines.firstChild?.nodeType === Node.TEXT_NODE) lines.replaceChildren();
        while (lines.childElementCount > rows.length) lines.lastChild.remove();
        rows.forEach((text, index) => {
          const row = lines.children[index] || lines.appendChild(document.createElement('div'));
          if (row.textContent !== (text || ' ')) row.textContent = text || ' ';
        });
      } else {
        lines.textContent = rows.map((_, index) => index + 1).join('\n');
      }
    }
    lines.style.width = editor.clientWidth + 'px';
    lines.style.height = editor.clientHeight + 'px';
    syncScroll();
  }

  editor.addEventListener('input', refresh);
  editor.addEventListener('scroll', syncScroll);
  new ResizeObserver(refresh).observe(editor);
  return {
    refresh,
    setEnabled(enabled) {
      lines.hidden = !enabled;
      body.classList.toggle('numbered', enabled);
      if (enabled) refresh();
      else {
        previous = undefined;
        lines.replaceChildren();
      }
    }
  };
}
