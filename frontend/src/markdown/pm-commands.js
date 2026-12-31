import {
  Fragment,
  InputRule,
  Selection,
  Slice,
  TextSelection,
  chainCommands,
  closeHistory,
  deleteSelection,
  inputRules,
  joinBackward,
  lift,
  liftListItem,
  newlineInCode,
  selectNodeBackward,
  setBlockType,
  splitBlock,
  splitListItem,
  textblockTypeInputRule,
  undo,
  redo,
  wrapInList,
  wrappingInputRule,
} from '../vendor/prosemirror/prosemirror.js';
import {markdownSchema} from './pm-schema.js';

const schema = markdownSchema;

export function isInsideNode(state, ...names) {
  const {$from, $to} = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    if (names.includes($from.node(d).type.name)) return true;
  }
  for (let d = $to.depth; d > 0; d--) {
    if (names.includes($to.node(d).type.name)) return true;
  }
  return false;
}

function findAncestor($pos, ...names) {
  for (let d = $pos.depth; d > 0; d--) {
    const node = $pos.node(d);
    if (names.includes(node.type.name)) {
      return {node, depth: d, pos: $pos.before(d), start: $pos.start(d), end: $pos.end(d)};
    }
  }
  return null;
}

export function canFormatBlock(state) {
  return !isInsideNode(state, 'code_block', 'frontmatter', 'table');
}

// --- Heading Commands ---

export function toggleHeadingCommand(level) {
  return (state, dispatch) => {
    if (!canFormatBlock(state)) return false;
    const {$from, $to} = state.selection;

    // Special OpenMind rule: converting an ordered_list item to a heading
    // splits the list and keeps its number prefix ("2. text" -> "## 2. text").
    const listItem = findAncestor($from, 'list_item');
    const orderedList = listItem && $from.node(listItem.depth - 1)?.type === schema.nodes.ordered_list
      ? {node: $from.node(listItem.depth - 1), depth: listItem.depth - 1, pos: $from.before(listItem.depth - 1)}
      : null;

    if (
      orderedList
      && orderedList.depth === 1
      && $to.pos <= listItem.pos + listItem.node.nodeSize
      && listItem.node.childCount === 1
      && listItem.node.firstChild.type === schema.nodes.paragraph
    ) {
      if (!dispatch) return true;
      const itemIndex = $from.index(orderedList.depth);
      const itemNumber = (orderedList.node.attrs.order ?? 1) + itemIndex;
      const delimiter = orderedList.node.attrs.delimiter || '.';
      const prefix = `${itemNumber}${delimiter} `;
      const para = listItem.node.firstChild;
      const relativeOffset = Math.max(0, $from.pos - ($from.start(listItem.depth + 1)));

      const beforeItems = [];
      const afterItems = [];
      orderedList.node.forEach((child, _off, idx) => {
        if (idx < itemIndex) beforeItems.push(child);
        else if (idx > itemIndex) afterItems.push(child);
      });

      const headingContent = Fragment.from([schema.text(prefix)]).append(para.content);
      const headingNode = schema.nodes.heading.create({level}, headingContent);

      const replacement = [];
      if (beforeItems.length) {
        replacement.push(schema.nodes.ordered_list.create(orderedList.node.attrs, beforeItems));
      }
      const headingOffsetInReplacement = replacement.reduce((sum, n) => sum + n.nodeSize, 0);
      replacement.push(headingNode);
      if (afterItems.length) {
        replacement.push(schema.nodes.ordered_list.create({
          ...orderedList.node.attrs,
          order: itemNumber + 1,
        }, afterItems));
      }

      const tr = state.tr.replaceWith(
        orderedList.pos,
        orderedList.pos + orderedList.node.nodeSize,
        Fragment.from(replacement),
      );
      const newCaret = orderedList.pos + headingOffsetInReplacement + 1 + prefix.length + relativeOffset;
      tr.setSelection(TextSelection.create(tr.doc, Math.min(newCaret, tr.doc.content.size)));
      dispatch(tr.scrollIntoView());
      return true;
    }

    // Standard heading toggle on paragraph/heading
    if ($from.sameParent($to) && $from.parent.type === schema.nodes.heading && $from.parent.attrs.level === level) {
      return setBlockType(schema.nodes.paragraph)(state, dispatch);
    }
    return setBlockType(schema.nodes.heading, {level})(state, dispatch);
  };
}

// --- List Commands ---

export function toggleListCommand(listTypeName) {
  return (state, dispatch) => {
    if (!canFormatBlock(state)) return false;
    const targetType = schema.nodes[listTypeName];
    const otherType = listTypeName === 'ordered_list' ? schema.nodes.bullet_list : schema.nodes.ordered_list;
    const {$from, $to} = state.selection;

    const currentList = findAncestor($from, 'ordered_list', 'bullet_list', 'task_list');
    if (currentList && $to.pos <= currentList.pos + currentList.node.nodeSize) {
      if (currentList.node.type === targetType) {
        // Toggle off: lift items out of list
        return liftListItem(schema.nodes.list_item)(state, dispatch);
      }
      if (currentList.node.type === otherType) {
        // Switch ordered <-> unordered preserving all items
        if (!dispatch) return true;
        const nextAttrs = listTypeName === 'ordered_list'
          ? {order: 1, delimiter: '.', tight: currentList.node.attrs.tight}
          : {marker: '-', tight: currentList.node.attrs.tight};
        const tr = state.tr.setNodeMarkup(currentList.pos, targetType, nextAttrs);
        dispatch(tr.scrollIntoView());
        return true;
      }
    }

    // Multi-paragraph selection that spans empty blank-line paragraphs:
    // skip the empty gap paragraphs between non-empty paragraphs so
    // "第一段\n\n第二段" becomes 2 list items rather than 3.
    const range = $from.blockRange($to);
    if (range && range.depth === 0 && range.endIndex - range.startIndex > 1) {
      const blocks = [];
      let allParagraphs = true;
      for (let i = range.startIndex; i < range.endIndex; i++) {
        const child = state.doc.child(i);
        if (child.type !== schema.nodes.paragraph) {
          allParagraphs = false;
          break;
        }
        blocks.push(child);
      }
      const nonEmpty = blocks.filter(b => b.content.size > 0);
      if (allParagraphs && nonEmpty.length > 1 && nonEmpty.length < blocks.length) {
        if (!dispatch) return true;
        const items = nonEmpty.map(p => schema.nodes.list_item.create(null, [p]));
        const listNode = targetType.create(null, items);
        const tr = state.tr.replaceWith(range.start, range.end, listNode);
        tr.setSelection(TextSelection.near(tr.doc.resolve(range.start + 2)));
        dispatch(tr.scrollIntoView());
        return true;
      }
    }

    return wrapInList(targetType)(state, dispatch);
  };
}

// --- Code Block Commands ---

export function insertCodeBlockCommand(state, dispatch) {
  if (!canFormatBlock(state)) return false;
  const {$from, $to, empty} = state.selection;
  const selectedText = empty ? '' : state.doc.textBetween($from.pos, $to.pos, '\n');

  // Inside a list item: attach code block to this or previous list item cleanly
  const listItem = findAncestor($from, 'list_item', 'task_item');
  if (listItem && $to.pos <= listItem.pos + listItem.node.nodeSize) {
    if (!dispatch) return true;
    const codeNode = schema.nodes.code_block.create({language: '', fence: '```'}, selectedText ? schema.text(selectedText) : null);
    const parentList = $from.node(listItem.depth - 1);
    const itemIndex = $from.index(listItem.depth - 1);
    const isEmptyItem = listItem.node.childCount === 1
      && listItem.node.firstChild.type === schema.nodes.paragraph
      && listItem.node.firstChild.content.size === 0;

    if (empty && isEmptyItem && itemIndex > 0) {
      // Remove empty list item and append code_block to previous list item
      const prevItem = parentList.child(itemIndex - 1);
      const prevItemEnd = listItem.pos - 1; // right before closing tag of prevItem
      const tr = state.tr;
      tr.delete(listItem.pos, listItem.pos + listItem.node.nodeSize);
      tr.insert(prevItemEnd, codeNode);
      tr.setSelection(TextSelection.create(tr.doc, prevItemEnd + 1));
      dispatch(tr.scrollIntoView());
      return true;
    }

    const tr = state.tr;
    if (!empty) {
      // Split around selection inside the paragraph so surrounding text stays
      const para = $from.parent;
      const paraStart = $from.start();
      const beforeText = para.content.cut(0, $from.pos - paraStart);
      const afterText = para.content.cut($to.pos - paraStart);
      const nodes = [];
      if (beforeText.size > 0) nodes.push(schema.nodes.paragraph.create(null, beforeText));
      else if (listItem.node.childCount === 1) nodes.push(schema.nodes.paragraph.create());
      const codeOffset = nodes.reduce((s, n) => s + n.nodeSize, 0);
      nodes.push(codeNode);
      if (afterText.size > 0) nodes.push(schema.nodes.paragraph.create(null, afterText));
      const paraPos = $from.before();
      tr.replaceWith(paraPos, paraPos + para.nodeSize, Fragment.from(nodes));
      tr.setSelection(TextSelection.create(tr.doc, paraPos + codeOffset + 1));
    } else {
      const insertPos = $from.after();
      tr.insert(insertPos, codeNode);
      tr.setSelection(TextSelection.create(tr.doc, insertPos + 1));
    }
    dispatch(tr.scrollIntoView());
    return true;
  }

  // Top-level or blockquote paragraph
  if (!dispatch) return true;
  const codeNode = schema.nodes.code_block.create({language: '', fence: '```'}, selectedText ? schema.text(selectedText) : null);
  const tr = state.tr;
  if ($from.sameParent($to) && $from.parent.type === schema.nodes.paragraph) {
    const para = $from.parent;
    const paraPos = $from.before();
    const paraStart = $from.start();
    const before = para.content.cut(0, $from.pos - paraStart);
    const after = para.content.cut($to.pos - paraStart);
    const nodes = [];
    if (before.size > 0) nodes.push(schema.nodes.paragraph.create(null, before));
    const codeOffset = nodes.reduce((s, n) => s + n.nodeSize, 0);
    nodes.push(codeNode);
    if (after.size > 0) nodes.push(schema.nodes.paragraph.create(null, after));
    tr.replaceWith(paraPos, paraPos + para.nodeSize, Fragment.from(nodes));
    tr.setSelection(TextSelection.create(tr.doc, paraPos + codeOffset + 1));
  } else {
    const from = $from.before(1);
    const to = $to.after(1);
    tr.replaceWith(from, to, codeNode);
    tr.setSelection(TextSelection.create(tr.doc, from + 1));
  }
  dispatch(tr.scrollIntoView());
  return true;
}

// --- Enter Commands ---

function handleFenceAndHrEnter(state, dispatch) {
  const {$from, empty} = state.selection;
  if (!empty || $from.parent.type !== schema.nodes.paragraph) return false;
  const text = $from.parent.textContent;

  // Fenced code block: ```lang or ~~~lang + Enter
  const fenceMatch = /^(`{3,}|~{3,})([^\n]*)$/.exec(text);
  if (fenceMatch) {
    const fence = fenceMatch[1];
    const info = fenceMatch[2].trim();
    if (fence[0] === '`' && info.includes('`')) return false;
    if (!dispatch) return true;
    const pos = $from.before();
    const codeNode = schema.nodes.code_block.create({language: info, fence});
    const tr = state.tr.replaceWith(pos, pos + $from.parent.nodeSize, codeNode);
    tr.setSelection(TextSelection.create(tr.doc, pos + 1));
    dispatch(tr.scrollIntoView());
    return true;
  }

  // Thematic break: --- / *** / ___ + Enter
  if (/^[ ]{0,3}(?:(\*[ ]*){3,}|(-[ ]*){3,}|(_[ ]*){3,})$/.test(text) && $from.depth === 1) {
    if (!dispatch) return true;
    const pos = $from.before();
    const nodes = Fragment.from([
      schema.nodes.horizontal_rule.create(),
      schema.nodes.paragraph.create(),
    ]);
    const tr = state.tr.replaceWith(pos, pos + $from.parent.nodeSize, nodes);
    tr.setSelection(TextSelection.create(tr.doc, pos + 2));
    dispatch(tr.scrollIntoView());
    return true;
  }

  return false;
}

function handleHeadingEnter(editor, {shift = false} = {}) {
  return (state, dispatch) => {
    const {$from, empty} = state.selection;
    if (!empty || $from.parent.type !== schema.nodes.heading || $from.depth !== 1) return false;

    // Caret at very start of top-level heading: insert empty paragraph above, keep caret in heading
    if ($from.parentOffset === 0) {
      if (!dispatch) return true;
      const headingPos = $from.before();
      const para = schema.nodes.paragraph.create();
      const tr = state.tr.insert(headingPos, para);
      tr.setSelection(TextSelection.create(tr.doc, headingPos + para.nodeSize + 1));
      dispatch(tr.scrollIntoView());
      return true;
    }

    if (shift) return false;

    // Caret at end of heading: create empty paragraph below & arm numbered-heading guard
    if ($from.parentOffset === $from.parent.content.size) {
      if (!dispatch) return true;
      const label = $from.parent.textContent;
      const numberMatch = /^\s*([0-9]+)([.)])/.exec(label);
      const afterPos = $from.after();
      const para = schema.nodes.paragraph.create();
      const tr = state.tr.insert(afterPos, para);
      tr.setSelection(TextSelection.create(tr.doc, afterPos + 1));
      dispatch(tr.scrollIntoView());
      if (numberMatch) {
        editor.headingContinuation = {
          marker: String(BigInt(numberMatch[1]) + 1n) + numberMatch[2],
          source: editor.getValue(),
        };
      }
      return true;
    }

    // Middle of heading: split into heading + paragraph
    if (!dispatch) return true;
    const heading = $from.parent;
    const splitOffset = $from.parentOffset;
    const headingPos = $from.before();
    const headContent = heading.content.cut(0, splitOffset);
    const tailContent = heading.content.cut(splitOffset);
    const nextHeading = schema.nodes.heading.create(heading.attrs, headContent);
    const nextPara = schema.nodes.paragraph.create(null, tailContent);
    const tr = state.tr.replaceWith(
      headingPos,
      headingPos + heading.nodeSize,
      Fragment.from([nextHeading, nextPara]),
    );
    tr.setSelection(TextSelection.create(tr.doc, headingPos + nextHeading.nodeSize + 1));
    dispatch(tr.scrollIntoView());
    return true;
  };
}

function handleListCodeContinuationEnter(state, dispatch) {
  const {$from, empty} = state.selection;
  if (!empty || $from.parent.type !== schema.nodes.paragraph || $from.parent.content.size !== 0) return false;
  const listItem = findAncestor($from, 'list_item');
  if (!listItem || $from.depth !== listItem.depth + 1) return false;
  const list = $from.node(listItem.depth - 1);
  if (list?.type !== schema.nodes.ordered_list) return false;
  const paraIndex = $from.index(listItem.depth);
  if (paraIndex === 0 || paraIndex !== listItem.node.childCount - 1) return false;
  if (listItem.node.child(paraIndex - 1).type !== schema.nodes.code_block) return false;

  if (!dispatch) return true;
  const paraPos = $from.before();
  const tr = state.tr;
  tr.delete(paraPos, paraPos + $from.parent.nodeSize);
  const newItemPos = tr.mapping.map(listItem.pos + listItem.node.nodeSize);
  const newItem = schema.nodes.list_item.create(null, [schema.nodes.paragraph.create()]);
  tr.insert(newItemPos, newItem);
  tr.setSelection(TextSelection.create(tr.doc, newItemPos + 2));
  dispatch(tr.scrollIntoView());
  return true;
}

function handleTableEnter(state, dispatch) {
  const {$from} = state.selection;
  const cell = findAncestor($from, 'table_header', 'table_cell');
  if (!cell) return false;
  const table = findAncestor($from, 'table');
  if (!table) return false;
  if (!dispatch) return true;

  // Move to same column in next row, or exit below table on last row
  const rowDepth = cell.depth - 1;
  const sectionDepth = cell.depth - 2;
  const colIndex = $from.index(rowDepth);
  const rowIndex = $from.index(sectionDepth);
  const section = $from.node(sectionDepth);

  let targetPos = null;
  if (rowIndex + 1 < section.childCount) {
    let pos = $from.start(sectionDepth);
    for (let r = 0; r <= rowIndex; r++) pos += section.child(r).nodeSize;
    const nextRow = section.child(rowIndex + 1);
    pos += 1; // into nextRow
    for (let c = 0; c < Math.min(colIndex, nextRow.childCount - 1); c++) pos += nextRow.child(c).nodeSize;
    targetPos = pos + 1;
  } else if (section.type === schema.nodes.table_head && table.node.childCount > 1) {
    const tbody = table.node.child(1);
    let pos = table.pos + 1 + section.nodeSize + 1 + 1; // into tbody -> first tr
    const firstRow = tbody.firstChild;
    for (let c = 0; c < Math.min(colIndex, firstRow.childCount - 1); c++) pos += firstRow.child(c).nodeSize;
    targetPos = pos + 1;
  }

  if (targetPos !== null) {
    const tr = state.tr.setSelection(TextSelection.near(state.doc.resolve(targetPos)));
    dispatch(tr.scrollIntoView());
    return true;
  }

  // Last row: move to paragraph after table (creating one if needed)
  const afterTable = table.pos + table.node.nodeSize;
  const tr = state.tr;
  if (afterTable >= state.doc.content.size) {
    tr.insert(afterTable, schema.nodes.paragraph.create());
  }
  tr.setSelection(TextSelection.near(tr.doc.resolve(afterTable + 1)));
  dispatch(tr.scrollIntoView());
  return true;
}

// --- Backspace Commands ---

function handleListBackspace(state, dispatch) {
  const {$from, empty} = state.selection;
  if (!empty || $from.parent.type !== schema.nodes.paragraph || $from.parentOffset !== 0) return false;
  const listItem = findAncestor($from, 'list_item');
  if (!listItem || $from.depth !== listItem.depth + 1) return false;
  const listDepth = listItem.depth - 1;
  const list = $from.node(listDepth);
  if (!list || (list.type !== schema.nodes.bullet_list && list.type !== schema.nodes.ordered_list)) return false;

  const paraIndex = $from.index(listItem.depth);
  const itemIndex = $from.index(listDepth);

  // Case 1: Empty continuation paragraph inside list item (paraIndex > 0)
  // Second Backspace exits the list into a paragraph outside!
  if (paraIndex > 0 && $from.parent.content.size === 0 && paraIndex === listItem.node.childCount - 1) {
    if (!dispatch) return true;
    const tr = state.tr;
    const paraPos = $from.before();
    const listPos = $from.before(listDepth);

    // Build updated current item without this trailing empty paragraph
    const keptChildren = [];
    for (let i = 0; i < listItem.node.childCount - 1; i++) keptChildren.push(listItem.node.child(i));
    const updatedItem = schema.nodes.list_item.create(listItem.node.attrs, keptChildren);

    const beforeItems = [];
    const afterItems = [];
    list.forEach((child, _off, idx) => {
      if (idx < itemIndex) beforeItems.push(child);
      else if (idx === itemIndex) beforeItems.push(updatedItem);
      else afterItems.push(child);
    });

    const newPara = schema.nodes.paragraph.create();
    const replacement = [list.type.create(list.attrs, beforeItems), newPara];
    const paraOffset = replacement[0].nodeSize;
    if (afterItems.length) {
      const nextAttrs = list.type === schema.nodes.ordered_list
        ? {...list.attrs, order: (list.attrs.order ?? 1) + beforeItems.length}
        : list.attrs;
      replacement.push(list.type.create(nextAttrs, afterItems));
    }

    tr.replaceWith(listPos, listPos + list.nodeSize, Fragment.from(replacement));
    tr.setSelection(TextSelection.create(tr.doc, listPos + paraOffset + 1));
    dispatch(closeHistory(tr).scrollIntoView());
    return true;
  }

  // Case 2: Empty non-first list item (paraIndex === 0, single empty paragraph, itemIndex > 0)
  // First Backspace merges as a continuation blank line inside the previous list item!
  if (
    paraIndex === 0
    && itemIndex > 0
    && listItem.node.childCount === 1
    && $from.parent.content.size === 0
  ) {
    if (!dispatch) return true;
    const prevItemEnd = listItem.pos - 1;
    const tr = state.tr;
    tr.delete(listItem.pos, listItem.pos + listItem.node.nodeSize);
    const contPara = schema.nodes.paragraph.create();
    tr.insert(prevItemEnd, contPara);
    tr.setSelection(TextSelection.create(tr.doc, prevItemEnd + 1));
    dispatch(closeHistory(tr).scrollIntoView());
    return true;
  }

  // Case 3: First list item at offset 0 -> lift out of list
  if (paraIndex === 0 && itemIndex === 0) {
    return liftListItem(schema.nodes.list_item)(state, dispatch);
  }

  return false;
}

function handleTaskItemBackspace(state, dispatch) {
  const {$from, empty} = state.selection;
  if (!empty || $from.parentOffset !== 0) return false;
  const taskItem = findAncestor($from, 'task_item');
  if (!taskItem || $from.index(taskItem.depth) !== 0) return false;
  return liftListItem(schema.nodes.task_item)(state, dispatch);
}

function handleCodeBlockBackspace(state, dispatch) {
  const {$from, empty} = state.selection;
  if (!empty || $from.parent.type !== schema.nodes.code_block) return false;
  if ($from.parentOffset !== 0) return false;
  if ($from.parent.content.size === 0) {
    return setBlockType(schema.nodes.paragraph)(state, dispatch);
  }
  return true; // Do not merge non-empty code block into previous paragraph accidentally
}

function handleTableCellBackspace(state) {
  const {$from, empty} = state.selection;
  if (!empty || $from.parentOffset !== 0) return false;
  return !!findAncestor($from, 'table_header', 'table_cell');
}

// --- Navigation & Tab Commands ---

export function moveTableCell(direction) {
  return (state, dispatch) => {
    const {$from} = state.selection;
    const cell = findAncestor($from, 'table_header', 'table_cell');
    const table = findAncestor($from, 'table');
    if (!cell || !table) return false;
    const cells = [];
    table.node.descendants((node, pos) => {
      if (node.type === schema.nodes.table_header || node.type === schema.nodes.table_cell) {
        cells.push(table.pos + 1 + pos);
        return false;
      }
      return true;
    });
    const idx = cells.indexOf(cell.pos);
    if (idx < 0) return false;
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= cells.length) return true;
    if (!dispatch) return true;
    const target = state.doc.resolve(cells[nextIdx] + 1);
    dispatch(state.tr.setSelection(TextSelection.near(target)).scrollIntoView());
    return true;
  };
}

function handleTabCommand(state, dispatch) {
  if (isInsideNode(state, 'table')) {
    return moveTableCell(1)(state, dispatch);
  }
  if (!dispatch) return true;
  dispatch(state.tr.insertText('    ').scrollIntoView());
  return true;
}

function handleCodeArrowDown(state, dispatch) {
  const {$from, empty} = state.selection;
  if (!empty || $from.parent.type !== schema.nodes.code_block) return false;
  const textAfter = $from.parent.textContent.slice($from.parentOffset);
  if (textAfter.includes('\n')) return false;

  // At last line of code block: move into next block, or create trailing paragraph
  const codeEnd = $from.after();
  const parentDepth = $from.depth - 1;
  const parentNode = $from.node(parentDepth);
  const indexInParent = $from.index(parentDepth);

  if (indexInParent + 1 < parentNode.childCount) {
    if (!dispatch) return true;
    dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(codeEnd))).scrollIntoView());
    return true;
  }

  // Last child in list item or doc: append an empty paragraph below so user can exit code cleanly
  if (parentNode.type === schema.nodes.list_item || parentNode.type === schema.nodes.task_item || parentDepth === 0) {
    if (!dispatch) return true;
    const para = schema.nodes.paragraph.create();
    const tr = state.tr.insert(codeEnd, para);
    tr.setSelection(TextSelection.create(tr.doc, codeEnd + 1));
    dispatch(tr.scrollIntoView());
    return true;
  }
  return false;
}

// --- Table Operations ---

export function createTableNode(rows, columns, existingTable = null) {
  const oldRows = [];
  if (existingTable) {
    const head = existingTable.firstChild;
    if (head?.firstChild) oldRows.push(head.firstChild);
    const body = existingTable.childCount > 1 ? existingTable.child(1) : null;
    if (body) body.forEach(r => oldRows.push(r));
  }
  const aligns = [];
  for (let c = 0; c < columns; c++) {
    const headerCell = oldRows[0] && c < oldRows[0].childCount ? oldRows[0].child(c) : null;
    aligns.push(headerCell?.attrs.align || null);
  }
  const buildRow = (rowIndex, isHeader) => {
    const cellType = isHeader ? schema.nodes.table_header : schema.nodes.table_cell;
    const oldRow = oldRows[rowIndex];
    const cells = [];
    for (let c = 0; c < columns; c++) {
      const oldCell = oldRow && c < oldRow.childCount ? oldRow.child(c) : null;
      cells.push(cellType.create({align: aligns[c]}, oldCell ? oldCell.content : null));
    }
    return schema.nodes.table_row.create(null, cells);
  };
  const head = schema.nodes.table_head.create(null, buildRow(0, true));
  if (rows <= 1) return schema.nodes.table.create(null, [head]);
  const bodyRows = [];
  for (let r = 1; r < rows; r++) bodyRows.push(buildRow(r, false));
  return schema.nodes.table.create(null, [head, schema.nodes.table_body.create(null, bodyRows)]);
}

// --- Input Rules ---

function markInputRule(regexp, markType) {
  return new InputRule(regexp, (state, match, start, end) => {
    if (isInsideNode(state, 'code_block', 'frontmatter')) return null;
    const full = match[0];
    const inner = match[2];
    const prefixLen = full.length - match[1].length;
    const from = start + prefixLen;
    if (!inner || state.doc.rangeHasMark(from, end, schema.marks.code)) return null;
    const tr = state.tr.replaceWith(from, end, schema.text(inner, [markType.create()]));
    tr.setStoredMarks([]);
    return tr;
  });
}

function unclosedPlainBacktickRuns(doc, pos, targetLength) {
  const $pos = doc.resolve(pos);
  let plain = '';
  const limit = $pos.parentOffset;
  let seen = 0;
  $pos.parent.forEach(child => {
    if (seen >= limit) return;
    const len = child.nodeSize;
    if (child.isText && !schema.marks.code.isInSet(child.marks)) {
      plain += child.text.slice(0, Math.max(0, limit - seen));
    } else {
      plain += ' ';
    }
    seen += len;
  });
  return [...plain.matchAll(/`+/g)].filter(m => m[0].length === targetLength).length;
}

export function buildInputRules() {
  return inputRules({
    rules: [
      // Headings # .. ######
      textblockTypeInputRule(/^(#{1,6})\s$/, schema.nodes.heading, match => ({level: match[1].length})),
      // Blockquote >
      wrappingInputRule(/^\s*>\s$/, schema.nodes.blockquote),
      // Ordered list 1. or 1)
      wrappingInputRule(
        /^(\d{1,9})([.)])\s$/,
        schema.nodes.ordered_list,
        match => ({order: Number(match[1]), delimiter: match[2], tight: true}),
        (match, node) => node.childCount + node.attrs.order === Number(match[1]),
      ),
      // Bullet list -, *, +
      wrappingInputRule(
        /^\s*([-+*])\s$/,
        schema.nodes.bullet_list,
        match => ({marker: match[1], tight: true}),
      ),
      // Task list inside bullet list item: [ ] or [x]
      new InputRule(/^\[([ xX])\]\s$/, (state, match, start, end) => {
        const {$from} = state.selection;
        const listItem = findAncestor($from, 'list_item');
        if (!listItem || $from.parentOffset !== end - start) return null;
        const list = $from.node(listItem.depth - 1);
        if (list?.type !== schema.nodes.bullet_list || list.childCount !== 1) return null;
        const checked = match[1].toLowerCase() === 'x';
        const listPos = $from.before(listItem.depth - 1);
        const taskList = schema.nodes.task_list.create(
          {marker: list.attrs.marker || '-', tight: list.attrs.tight},
          [schema.nodes.task_item.create({checked}, [schema.nodes.paragraph.create()])],
        );
        const tr = state.tr.replaceWith(listPos, listPos + list.nodeSize, taskList);
        tr.setSelection(TextSelection.create(tr.doc, listPos + 3));
        return tr;
      }),
      // Double-backtick inline code: ``a ` b`` or `` ` ``
      new InputRule(/(?:^|[^`])(``([^`\n]*(?:`[^`\n]+)*)``)$/, (state, match, start, end) => {
        if (isInsideNode(state, 'code_block', 'frontmatter')) return null;
        let inner = match[2];
        if (!inner) return null;
        const prefixLen = match[0].length - match[1].length;
        const from = start + prefixLen;
        if (state.doc.rangeHasMark(from, end, schema.marks.code)) return null;
        if (inner.startsWith(' ') && inner.endsWith(' ') && /[^ ]/.test(inner)) {
          inner = inner.slice(1, -1);
        }
        const tr = state.tr.replaceWith(from, end, schema.text(inner, [schema.marks.code.create()]));
        tr.setStoredMarks([]);
        return tr;
      }),
      // Single-backtick inline code: `code` (avoids empty ``, triple ```, or matching inside an unclosed `` opener)
      new InputRule(/(?:^|[^`])(`([^`\n]+)`)$/, (state, match, start, end) => {
        if (isInsideNode(state, 'code_block', 'frontmatter')) return null;
        const inner = match[2];
        if (!inner) return null;
        const prefixLen = match[0].length - match[1].length;
        const from = start + prefixLen;
        if (state.doc.rangeHasMark(from, end, schema.marks.code)) return null;
        if (unclosedPlainBacktickRuns(state.doc, from, 2) % 2 === 1) return null;
        const tr = state.tr.replaceWith(from, end, schema.text(inner, [schema.marks.code.create()]));
        tr.setStoredMarks([]);
        return tr;
      }),
      // Bold **text**
      markInputRule(/(?:^|[^*])(\*\*([^*\n]+)\*\*)$/, schema.marks.strong),
      // Italic *text*
      markInputRule(/(?:^|[^*])(\*([^*\n]+)\*)$/, schema.marks.em),
      // Strikethrough ~~text~~
      markInputRule(/(?:^|[^~])(~~([^~\n]+)~~)$/, schema.marks.strike),
    ],
  });
}

export function buildKeymap(editor) {
  const gated = cmd => (state, dispatch, view) => {
    if (editor.readOnly || editor.composing) return false;
    if (!editor.onBeforeInput(editor.currentSource(), {type: 'keydown'})) return true;
    return cmd(state, dispatch, view);
  };

  const enterCmd = chainCommands(
    newlineInCode,
    handleTableEnter,
    handleFenceAndHrEnter,
    handleHeadingEnter(editor, {shift: false}),
    handleListCodeContinuationEnter,
    splitListItem(schema.nodes.task_item),
    splitListItem(schema.nodes.list_item),
    splitBlock,
  );

  const shiftEnterCmd = chainCommands(
    newlineInCode,
    handleHeadingEnter(editor, {shift: true}),
    (state, dispatch) => {
      if (!dispatch) return true;
      dispatch(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()).scrollIntoView());
      return true;
    },
  );

  const backspaceCmd = chainCommands(
    deleteSelection,
    handleTableCellBackspace,
    handleCodeBlockBackspace,
    handleTaskItemBackspace,
    handleListBackspace,
    joinBackward,
    selectNodeBackward,
  );

  return {
    'Mod-z': gated(undo),
    'Shift-Mod-z': gated(redo),
    'Mod-y': gated(redo),
    'Enter': gated(enterCmd),
    'Shift-Enter': gated(shiftEnterCmd),
    'Backspace': gated(backspaceCmd),
    'Tab': gated(handleTabCommand),
    'Shift-Tab': gated(moveTableCell(-1)),
    'ArrowDown': (state, dispatch, view) => {
      if (editor.readOnly || editor.composing) return false;
      return handleCodeArrowDown(state, dispatch, view);
    },
    'Mod-b': gated((state, dispatch) => {
      if (!canFormatBlock(state)) return false;
      return toggleMarkSimple(schema.marks.strong)(state, dispatch);
    }),
    'Mod-i': gated((state, dispatch) => {
      if (!canFormatBlock(state)) return false;
      return toggleMarkSimple(schema.marks.em)(state, dispatch);
    }),
  };
}

function toggleMarkSimple(markType) {
  return (state, dispatch) => {
    const {from, to, empty, $cursor} = state.selection;
    if (empty) {
      if (!$cursor) return false;
      const active = markType.isInSet(state.storedMarks || $cursor.marks());
      if (dispatch) dispatch(active ? state.tr.removeStoredMark(markType) : state.tr.addStoredMark(markType.create()));
      return true;
    }
    const hasMark = state.doc.rangeHasMark(from, to, markType);
    if (dispatch) dispatch(hasMark ? state.tr.removeMark(from, to, markType) : state.tr.addMark(from, to, markType.create()));
    return true;
  };
}
