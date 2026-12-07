import {isMindMapPath} from '../document/document-mode.js';

export function createFileTree({tree,searchInput,searchButton,state,preview,fileActions,fileTreeHover,fileTreeDrag,openDocument,listDirectory,report}) {
  const directories = new Map();
  let generation = 0;
  let needsRender = false;
  let hideExtensions = false;

  let query = '';
  let searchGeneration = 0;
  let searchIndex = null;
  let results = new Map();
  let searchStatus = '';
  const collapsedResults = new Set();
  const normalize = text => text.normalize('NFC').toLowerCase();

  function filterIndex() {
    results = new Map();
    function visit(path) {
      const entries = (searchIndex.get(path) || []).filter(entry =>
        entry.directory ? visit(entry.path) : normalize(entry.name).includes(query));
      results.set(path, entries);
      return entries.length > 0;
    }
    if (searchIndex) visit('');
    render();
  }

  async function loadSearchIndex() {
    const request = ++searchGeneration;
    if (!searchIndex) {
      searchStatus = '正在搜索…';
      render();
    }
    const index = new Map();
    const pending = [''];
    let incomplete = false;
    while (pending.length) {
      const path = pending.pop();
      try {
        const entries = preview ? directories.get(path) || [] : await listDirectory(path);
        if (request !== searchGeneration) return;
        index.set(path, entries);
        for (const entry of entries) if (entry.directory) pending.push(entry.path);
      } catch (error) {
        if (request !== searchGeneration) return;
        incomplete = true;
        if (!path) report(error);
      }
    }
    searchStatus = incomplete ? '部分目录无法读取' : '';
    searchIndex = index;
    filterIndex();
  }

  function updateQuery() {
    const next = normalize(searchInput.value.trim());
    if (next === query) return;
    const firstQuery = !query;
    query = next;
    collapsedResults.clear();
    if (!query) {
      searchGeneration++;
      searchIndex = null;
      results.clear();
      render();
    } else if (firstQuery) void loadSearchIndex();
    else if (searchIndex) filterIndex();
  }

  function closeSearch() {
    searchInput.hidden = true;
    searchButton.setAttribute('aria-expanded', 'false');
    searchInput.value = '';
    updateQuery();
  }

  searchButton.onclick = () => {
    if (!searchInput.hidden) return closeSearch();
    searchInput.hidden = false;
    searchButton.setAttribute('aria-expanded', 'true');
    searchInput.focus();
  };
  searchInput.addEventListener('input', updateQuery);
  searchInput.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      closeSearch();
      searchButton.focus();
    }
  });

  async function refresh({duringDrag=false,afterMove=false}={}) {
    if (!state.workspace || preview || (state.fileDragging && !duringDrag) || (state.fileMoving && !afterMove)) return;
    const searchRefresh = query ? loadSearchIndex() : null;
    const request = ++generation;
    const previous = JSON.stringify([...directories]);
    await Promise.all([...state.expanded].map(async path => {
      try {
        const entries = await listDirectory(path);
        if (request === generation) directories.set(path, entries);
      } catch (error) {
        if (request !== generation) return;
        if (!path) report(error);
        else {
          state.expanded.delete(path);
          directories.delete(path);
        }
      }
    }));
    await searchRefresh;
    if (request === generation && (needsRender || previous !== JSON.stringify([...directories]))) {
      needsRender = false;
      render();
    }
  }

  async function choose(entry) {
    fileActions.closeMenu();
    if (state.navigating || state.closing) return;
    if (!entry.directory) return openDocument(entry.path);
    if (query) {
      if (collapsedResults.has(entry.path)) collapsedResults.delete(entry.path);
      else collapsedResults.add(entry.path);
      render();
      return;
    }
    state.selectedDir = entry.path;
    if (state.expanded.has(entry.path)) state.expanded.delete(entry.path);
    else state.expanded.add(entry.path);
    needsRender = true;
    await refresh();
  }

  function displayName(entry) {
    if (entry.directory) return entry.name;
    if (hideExtensions) return entry.name.replace(/\.(mind\.md|md|markdown)$/i,'');
    return isMindMapPath(entry.path) ? entry.name.replace(/\.md$/i,'') : entry.name;
  }

  function render() {
    fileTreeHover.hide();
    fileActions.closeMenu();
    if (!state.workspace) return;
    const fragment = document.createDocumentFragment();
    function appendDirectory(path, depth) {
      for (const entry of (query ? results : directories).get(path) || []) {
        const expanded = entry.directory && (query ? !collapsedResults.has(entry.path) : state.expanded.has(entry.path));
        const row = document.createElement('button');
        row.className = 'tree-row';
        row.classList.toggle('selected', state.snapshot?.path === entry.path);
        row.classList.toggle('dir-selected', entry.directory && state.selectedDir === entry.path);
        row.classList.toggle('file-drag-source', fileTreeDrag.source === entry.path);
        row.style.paddingLeft = (9 + depth * 16) + 'px';
        Object.assign(row.dataset, {path:entry.path,name:entry.name,directory:String(entry.directory)});
        const arrow = document.createElement('span');
        arrow.className = 'tree-arrow';
        arrow.setAttribute('aria-hidden', 'true');
        if (entry.directory) {
          arrow.classList.toggle('expanded', expanded);
          arrow.innerHTML = '<svg viewBox="0 0 9 9" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2 6 4.5 3 7"/></svg>';
        }
        const symbol = document.createElement('span');
        symbol.className = 'tree-symbol';
        symbol.textContent = entry.alias ? '↗' : entry.directory ? '▱' : isMindMapPath(entry.path) ? '⋈' : '≡';
        const name = document.createElement('span');
        name.className = 'tree-name';
        name.textContent = displayName(entry);
        row.append(arrow, symbol, name);
        fragment.append(row);
        fileActions.bindRow(row, entry);
        row.addEventListener('click', () => choose(entry));
        if (expanded) appendDirectory(entry.path, depth + 1);
      }
    }
    appendDirectory('', 0);
    if (!fragment.childNodes.length || (query && searchStatus)) {
      const empty = document.createElement('p');
      empty.className = 'tree-placeholder';
      empty.textContent = query ? searchStatus || '没有匹配的文件' : '这里还没有 Markdown 文件。';
      fragment.append(empty);
    }
    tree.replaceChildren(fragment);
  }

  return {
    refresh, render, closeSearch,
    invalidate() { searchGeneration++; searchIndex = null; results.clear(); generation++; directories.clear(); needsRender = true; },
    cancelRefresh() { generation++; },
    setHideExtensions(value) { hideExtensions = value; render(); },
    setPreviewEntries(entries) { directories.set('', entries); }
  };
}
