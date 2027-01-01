import {DOMPurify, TextSelection} from '../vendor/prosemirror/prosemirror.js';

export function resolveAssetUrl(src, base) {
  if (!src || !base) return src || '';
  if (/^(?:data:|blob:|https?:|mailto:|#)/i.test(src) || src.startsWith('/')) return src;
  return base + src.replace(/^\.\//, '');
}

function sanitizeHtml(raw, base) {
  const clean = DOMPurify.sanitize(raw || '', {
    ADD_TAGS: ['details', 'summary', 'sub', 'sup', 'mark', 'kbd'],
    ADD_ATTR: ['open', 'align', 'target', 'rel'],
  });
  if (!base || !clean.includes('src=')) return clean;
  const host = document.createElement('div');
  host.innerHTML = clean;
  for (const img of host.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src');
    if (src) img.setAttribute('src', resolveAssetUrl(src, base));
  }
  return host.innerHTML;
}

export function createNodeViews(editor) {
  return {
    code_block(node, view, getPos) {
      let currentNode = node;
      const dom = document.createElement('div');
      dom.className = 'pm-code-block';
      dom.setAttribute('data-type', 'code-block');

      const pre = document.createElement('pre');
      const code = document.createElement('code');
      pre.append(code);

      const closeMarker = document.createElement('span');
      closeMarker.setAttribute('data-type', 'code-block-close-marker');
      closeMarker.contentEditable = 'false';

      const info = document.createElement('span');
      info.setAttribute('data-type', 'code-block-info');
      info.setAttribute('role', 'textbox');
      info.setAttribute('aria-label', '代码语言');
      info.spellcheck = false;
      info.contentEditable = editor.readOnly ? 'false' : 'true';

      dom.append(pre, closeMarker, info);

      function syncLanguageDom(lang) {
        code.className = lang ? 'language-' + lang : '';
        if (document.activeElement !== info && info.textContent !== lang) {
          info.textContent = lang;
        }
      }

      syncLanguageDom(node.attrs.language || '');

      function commitLanguage() {
        if (editor.readOnly || editor.composing) return;
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (typeof pos !== 'number') return;
        const nextLang = info.textContent.replace(/[\r\n\u200B]/g, '').trim();
        if (nextLang === (currentNode.attrs.language || '')) return;
        if (!editor.onBeforeInput(editor.currentSource(), {data: nextLang})) {
          info.textContent = currentNode.attrs.language || '';
          return;
        }
        code.className = nextLang ? 'language-' + nextLang : '';
        const tr = view.state.tr.setNodeMarkup(pos, null, {
          ...currentNode.attrs,
          language: nextLang,
        });
        view.dispatch(tr);
      }
      info._commitLanguage = commitLanguage;

      let infoComposing = false;
      info.addEventListener('compositionstart', () => { infoComposing = true; });
      info.addEventListener('compositionend', () => { infoComposing = false; commitLanguage(); });
      info.addEventListener('input', () => { if (!infoComposing) commitLanguage(); });
      info.addEventListener('keydown', event => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          commitLanguage();
          const pos = typeof getPos === 'function' ? getPos() : null;
          if (typeof pos === 'number') {
            const tr = view.state.tr.setSelection(TextSelection.create(view.state.doc, pos + 1));
            view.dispatch(tr);
            view.focus();
          }
        }
      });
      info.addEventListener('focus', () => {
        dom.setAttribute('data-code-caret', '');
      });
      info.addEventListener('blur', () => {
        commitLanguage();
        if (!dom.contains(window.getSelection()?.focusNode)) {
          dom.removeAttribute('data-code-caret');
        }
      });

      // Keep programmatic test mutations to info.textContent synchronized too
      const infoObserver = new MutationObserver(() => {
        if (!infoComposing && document.activeElement !== info) {
          const nextLang = info.textContent.replace(/[\r\n\u200B]/g, '').trim();
          if (nextLang !== (currentNode.attrs.language || '')) {
            code.className = nextLang ? 'language-' + nextLang : '';
            const pos = typeof getPos === 'function' ? getPos() : null;
            if (typeof pos === 'number' && !editor.readOnly) {
              view.dispatch(view.state.tr.setNodeMarkup(pos, null, {
                ...currentNode.attrs,
                language: nextLang,
              }));
            }
          }
        }
      });
      infoObserver.observe(info, {childList: true, characterData: true, subtree: true});

      return {
        dom,
        contentDOM: code,
        update(updatedNode) {
          if (updatedNode.type !== currentNode.type) return false;
          currentNode = updatedNode;
          info.contentEditable = editor.readOnly ? 'false' : 'true';
          syncLanguageDom(updatedNode.attrs.language || '');
          return true;
        },
        stopEvent(event) {
          return info.contains(event.target) || closeMarker.contains(event.target);
        },
        ignoreMutation(mutation) {
          if (mutation.type === 'selection') return info.contains(mutation.target) || closeMarker.contains(mutation.target);
          return !code.contains(mutation.target);
        },
        destroy() {
          infoObserver.disconnect();
        },
      };
    },

    frontmatter(node) {
      const dom = document.createElement('div');
      dom.className = 'pm-frontmatter';
      dom.setAttribute('data-type', 'yaml-front-matter');

      const openMarker = document.createElement('span');
      openMarker.setAttribute('data-type', 'yaml-front-matter-open-marker');
      openMarker.contentEditable = 'false';
      openMarker.textContent = '---';

      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.setAttribute('data-type', 'yaml-front-matter');
      pre.append(code);

      const closeMarker = document.createElement('span');
      closeMarker.setAttribute('data-type', 'yaml-front-matter-close-marker');
      closeMarker.contentEditable = 'false';
      closeMarker.textContent = '---';

      dom.append(openMarker, pre, closeMarker);
      return {
        dom,
        contentDOM: code,
        update(updatedNode) {
          return updatedNode.type === node.type;
        },
        ignoreMutation(mutation) {
          return !code.contains(mutation.target);
        },
      };
    },

    html_block(node) {
      let currentRaw = node.attrs.raw;
      const dom = document.createElement('div');
      dom.className = 'pm-html-block';
      dom.setAttribute('data-type', 'html-block');
      dom.contentEditable = 'false';

      const preview = document.createElement('div');
      preview.className = 'pm-html-preview';
      preview.innerHTML = sanitizeHtml(currentRaw, editor.assetBase);
      dom.append(preview);

      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type !== node.type) return false;
          if (updatedNode.attrs.raw !== currentRaw) {
            currentRaw = updatedNode.attrs.raw;
            preview.innerHTML = sanitizeHtml(currentRaw, editor.assetBase);
          }
          return true;
        },
        stopEvent(event) {
          return !!event.target.closest?.('a,summary,details');
        },
        ignoreMutation() {
          return true;
        },
      };
    },

    html_inline(node) {
      let currentRaw = node.attrs.raw;
      const dom = document.createElement('span');
      dom.className = 'pm-html-inline';
      dom.contentEditable = 'false';
      dom.innerHTML = sanitizeHtml(currentRaw, editor.assetBase);
      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type !== node.type) return false;
          if (updatedNode.attrs.raw !== currentRaw) {
            currentRaw = updatedNode.attrs.raw;
            dom.innerHTML = sanitizeHtml(currentRaw, editor.assetBase);
          }
          return true;
        },
        ignoreMutation() {
          return true;
        },
      };
    },

    image(node, view, getPos) {
      let currentNode = node;
      const dom = document.createElement('span');
      dom.className = 'pm-image';
      dom.setAttribute('data-type', 'img');
      dom.contentEditable = 'false';

      const img = document.createElement('img');
      function sync(n) {
        img.src = resolveAssetUrl(n.attrs.src, editor.assetBase);
        img.setAttribute('data-src', n.attrs.src || '');
        img.alt = n.attrs.alt || '';
        if (n.attrs.title) img.title = n.attrs.title;
        else img.removeAttribute('title');
      }
      sync(node);
      dom.append(img);

      dom.addEventListener('mousedown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (typeof pos !== 'number') return;
        view.focus();
        const tr = view.state.tr.setSelection(TextSelection.create(view.state.doc, pos + 1));
        view.dispatch(tr);
      });

      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type !== currentNode.type) return false;
          currentNode = updatedNode;
          sync(updatedNode);
          return true;
        },
        ignoreMutation() {
          return true;
        },
      };
    },

    task_item(node, view, getPos) {
      let currentNode = node;
      const dom = document.createElement('li');
      dom.className = 'pm-task-item';
      dom.setAttribute('data-checked', String(node.attrs.checked));

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !!node.attrs.checked;
      checkbox.contentEditable = 'false';

      const body = document.createElement('div');
      body.className = 'pm-task-body';
      dom.append(checkbox, body);

      checkbox.addEventListener('mousedown', event => {
        event.preventDefault();
      });

      checkbox.addEventListener('click', event => {
        event.stopPropagation();
        if (editor.readOnly || !editor.onBeforeInput(editor.currentSource(), event)) {
          event.preventDefault();
          checkbox.checked = !!currentNode.attrs.checked;
          return;
        }
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (typeof pos !== 'number') return;
        const checked = !currentNode.attrs.checked;
        checkbox.checked = checked;
        const tr = view.state.tr.setNodeMarkup(pos, null, {...currentNode.attrs, checked});
        view.dispatch(tr);
        const selection = window.getSelection();
        if (selection && editor.editable.contains(selection.anchorNode)) {
          selection.removeAllRanges();
        }
      });

      return {
        dom,
        contentDOM: body,
        update(updatedNode) {
          if (updatedNode.type !== currentNode.type) return false;
          currentNode = updatedNode;
          checkbox.checked = !!updatedNode.attrs.checked;
          dom.setAttribute('data-checked', String(updatedNode.attrs.checked));
          return true;
        },
        stopEvent(event) {
          return event.target === checkbox;
        },
        ignoreMutation(mutation) {
          return mutation.target === checkbox || !body.contains(mutation.target);
        },
      };
    },

    table(node) {
      const dom = document.createElement('table');
      return {
        dom,
        contentDOM: dom,
        update(updatedNode) {
          return updatedNode.type === node.type;
        },
        ignoreMutation(mutation) {
          return mutation.type === 'attributes' && mutation.attributeName === 'data-table-layout';
        },
      };
    },
  };
}
