export async function imageElementToPngDataUrl(img) {
  if (!img) throw new Error('未找到图片');
  if (!img.complete) {
    await new Promise((resolve, reject) => {
      img.addEventListener('load', resolve, {once: true});
      img.addEventListener('error', () => reject(new Error('图片尚未加载完成')), {once: true});
    });
  }
  const width = img.naturalWidth || img.width || img.clientWidth;
  const height = img.naturalHeight || img.height || img.clientHeight;
  if (!width || !height) throw new Error('图片尚未加载完成，无法复制');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前环境无法复制图片');
  ctx.drawImage(img, 0, 0, width, height);
  try {
    const dataURL = canvas.toDataURL('image/png');
    if (!dataURL.startsWith('data:image/png;base64,')) throw new Error('当前环境无法复制图片');
    return dataURL;
  } catch {
    throw new Error('无法复制该外部图片');
  }
}

async function writeBrowserClipboardPng(dataURL) {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('当前环境不支持复制图片');
  }
  const response = await fetch(dataURL);
  const blob = await response.blob();
  await navigator.clipboard.write([new ClipboardItem({'image/png': blob})]);
}

export function bindImageContextMenu(editor, {copyImage, onNotice, onError} = {}) {
  if (typeof document === 'undefined' || !editor.container) return {close() {}};

  const menu = document.createElement('div');
  menu.className = 'file-context-menu image-context-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', '图片操作');
  menu.hidden = true;

  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.dataset.action = 'copy';
  copyButton.setAttribute('role', 'menuitem');
  copyButton.textContent = '复制图片';

  const deleteButton = document.createElement('button');
  deleteButton.type = 'button';
  deleteButton.dataset.action = 'delete';
  deleteButton.setAttribute('role', 'menuitem');
  deleteButton.textContent = '删除图片';

  menu.append(copyButton, deleteButton);
  document.body.append(menu);

  let target = null;

  function close(restoreFocus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    target = null;
    if (restoreFocus && editor.editable?.isConnected) {
      editor.focus?.();
    }
  }

  function show(event) {
    const wrapper = event.target.closest?.('.pm-image');
    const htmlImg = wrapper ? null : event.target.closest?.('.pm-html-block img, .pm-html-inline img');
    const img = wrapper ? wrapper.querySelector('img') : htmlImg;
    if (!img || !editor.container.contains(img)) return;

    event.preventDefault();
    event.stopPropagation();

    const found = wrapper ? editor._findImagePos(wrapper) : null;
    target = {img, found};

    const canDelete = !editor.readOnly && !!found;
    deleteButton.hidden = !canDelete;

    menu.hidden = false;
    menu.style.left = '0px';
    menu.style.top = '0px';
    const bounds = menu.getBoundingClientRect();
    const x = Number.isFinite(event.clientX) ? event.clientX : 8;
    const y = Number.isFinite(event.clientY) ? event.clientY : 8;
    menu.style.left = Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8)) + 'px';
    copyButton.focus({preventScroll: true});
  }

  copyButton.addEventListener('click', async () => {
    const current = target;
    close(true);
    if (!current?.img) return;
    try {
      const dataURL = await imageElementToPngDataUrl(current.img);
      if (copyImage) {
        await copyImage(dataURL);
      } else {
        await writeBrowserClipboardPng(dataURL);
      }
      onNotice?.('已复制图片');
    } catch (error) {
      onError?.(error);
    }
  });

  deleteButton.addEventListener('click', () => {
    const current = target;
    close(true);
    if (!current?.found) return;
    editor.deleteImageAt(current.found.pos, current.found.node);
  });

  menu.addEventListener('keydown', event => {
    if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      close(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const visible = [copyButton, deleteButton].filter(btn => !btn.hidden);
    const index = visible.indexOf(document.activeElement);
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? visible.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length;
    visible[next]?.focus({preventScroll: true});
  });

  editor.container.addEventListener('contextmenu', show);
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !menu.contains(event.target)) close();
  });
  document.addEventListener('focusin', event => {
    if (!menu.hidden && !menu.contains(event.target)) close();
  });
  document.addEventListener('scroll', () => close(), true);
  window.addEventListener('resize', () => close());

  return {close, menu};
}
