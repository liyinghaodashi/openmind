import {MarkdownIt} from '../vendor/prosemirror/prosemirror.js';
import {markdownSchema, normalizeAlign} from './pm-schema.js';

const md = new MarkdownIt('default', {html: true, linkify: false, breaks: false});
md.disable('code');
const GOOD_DATA_IMAGE_RE = /^data:image\/(?:avif|apng|bmp|gif|heic|heif|ico|jpeg|jpg|png|svg\+xml|tiff|webp|x-icon|vnd\.microsoft\.icon)(?:;[^,]*)?,/i;
const defaultValidateLink = md.validateLink.bind(md);
md.validateLink = url => {
  const trimmed = String(url || '').trim();
  if (GOOD_DATA_IMAGE_RE.test(trimmed)) return true;
  return defaultValidateLink(url);
};

const schema = markdownSchema;
const FRONTMATTER_RE = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;
const TASK_PREFIX_RE = /^\[([ xX])\](?: ([\s\S]*)|$)/;

function splitLeadingFrontmatter(source) {
  const match = FRONTMATTER_RE.exec(source);
  if (!match) return {frontmatter: null, body: source};
  return {
    frontmatter: match[1],
    body: source.slice(match[0].length),
  };
}

function emptyParagraph() {
  return schema.nodes.paragraph.create();
}

function parseCellAlign(token) {
  const style = token.attrGet?.('style') || '';
  const match = /text-align\s*:\s*(left|center|right)/i.exec(style);
  return normalizeAlign(match?.[1]);
}

function collectPairedHtml(children, startIndex) {
  const first = children[startIndex].content;
  const open = /^<([a-zA-Z][\w:-]*)(?:\s[^>]*)?>$/.exec(first);
  if (!open || first.endsWith('/>')) return {raw: first, nextIndex: startIndex};
  const tag = open[1].toLowerCase();
  const voidTags = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  if (voidTags.has(tag)) return {raw: first, nextIndex: startIndex};
  const closeRe = new RegExp(`^</${tag}\\s*>$`, 'i');
  const openRe = new RegExp(`^<${tag}(?:\\s[^>]*)?>$`, 'i');
  let depth = 1;
  let raw = first;
  for (let i = startIndex + 1; i < children.length; i++) {
    const child = children[i];
    if (child.type === 'html_inline') {
      raw += child.content;
      if (closeRe.test(child.content)) {
        depth--;
        if (depth === 0) return {raw, nextIndex: i};
      } else if (openRe.test(child.content) && !child.content.endsWith('/>')) {
        depth++;
      }
    } else if (child.type === 'text' || child.type === 'code_inline') {
      raw += child.type === 'code_inline' ? `<code>${child.content}</code>` : child.content;
    } else if (child.type === 'softbreak') {
      raw += '\n';
    } else {
      break;
    }
  }
  return {raw: first, nextIndex: startIndex};
}

function parseInlineTokens(children, {splitSoftbreaks = false} = {}) {
  const lines = [[]];
  let marks = [];

  function pushNode(node) {
    if (node) lines[lines.length - 1].push(node);
  }

  function pushText(text, extraMarks = marks) {
    if (!text) return;
    const current = lines[lines.length - 1];
    const prev = current[current.length - 1];
    if (prev?.isText && sameMarks(prev.marks, extraMarks)) {
      current[current.length - 1] = schema.text(prev.text + text, extraMarks);
    } else {
      current.push(schema.text(text, extraMarks));
    }
  }

  for (let i = 0; i < (children?.length || 0); i++) {
    const token = children[i];
    switch (token.type) {
      case 'text':
        pushText(token.content);
        break;
      case 'code_inline':
        pushText(token.content, [schema.marks.code.create()]);
        break;
      case 'strong_open':
        marks = schema.marks.strong.create().addToSet(marks);
        break;
      case 'strong_close':
        marks = schema.marks.strong.removeFromSet(marks);
        break;
      case 'em_open':
        marks = schema.marks.em.create().addToSet(marks);
        break;
      case 'em_close':
        marks = schema.marks.em.removeFromSet(marks);
        break;
      case 's_open':
        marks = schema.marks.strike.create().addToSet(marks);
        break;
      case 's_close':
        marks = schema.marks.strike.removeFromSet(marks);
        break;
      case 'link_open': {
        const href = token.attrGet('href') || '';
        const title = token.attrGet('title') || null;
        marks = schema.marks.link.create({href, title}).addToSet(marks);
        break;
      }
      case 'link_close':
        marks = schema.marks.link.removeFromSet(marks);
        break;
      case 'image': {
        const src = token.attrGet('src') || '';
        const title = token.attrGet('title') || null;
        const alt = token.content || (token.children || []).map(c => c.content).join('');
        pushNode(schema.nodes.image.create({src, alt, title}, null, marks));
        break;
      }
      case 'softbreak':
        if (splitSoftbreaks) lines.push([]);
        else pushNode(schema.nodes.hard_break.create());
        break;
      case 'hardbreak':
        pushNode(schema.nodes.hard_break.create());
        break;
      case 'html_inline': {
        if (/^<br\s*\/?>$/i.test(token.content)) {
          pushNode(schema.nodes.hard_break.create());
        } else {
          const {raw, nextIndex} = collectPairedHtml(children, i);
          i = nextIndex;
          pushNode(schema.nodes.html_inline.create({raw}, null, marks));
        }
        break;
      }
      default:
        if (token.content) pushText(token.content);
        break;
    }
  }
  return lines;
}

function sameMarks(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!a[i].eq(b[i])) return false;
  }
  return true;
}

function prependLeadSpaces(nodes, lead) {
  if (!lead) return nodes;
  if (!nodes.length) return [schema.text(lead)];
  if (nodes[0].isText && !nodes[0].marks.length) {
    return [schema.text(lead + nodes[0].text), ...nodes.slice(1)];
  }
  return [schema.text(lead), ...nodes];
}

function detectTaskItem(blocks) {
  const first = blocks[0];
  if (!first || first.type !== schema.nodes.paragraph) return null;
  const firstChild = first.firstChild;
  if (!firstChild?.isText || firstChild.marks.length) return null;
  const match = TASK_PREFIX_RE.exec(firstChild.text);
  if (!match) return null;
  const checked = match[1].toLowerCase() === 'x';
  const rest = match[2] ?? '';
  const children = [];
  if (rest) children.push(schema.text(rest));
  for (let i = 1; i < first.childCount; i++) children.push(first.child(i));
  const updatedFirst = schema.nodes.paragraph.create(null, children);
  return {checked, blocks: [updatedFirst, ...blocks.slice(1)]};
}

function parseBlockStream(tokens, startIndex, endType, rawLines, topLevel) {
  const blocks = [];
  let i = startIndex;
  let cursorLine = 0;
  let prevType = null;

  function emitGap(startLine, nextType) {
    if (!topLevel || startLine == null) return;
    if (prevType === null) {
      for (let g = 0; g < startLine; g++) blocks.push(emptyParagraph());
      return;
    }
    const gapLines = startLine - cursorLine;
    if (gapLines <= 0) return;
    const extra = prevType === 'paragraph' && nextType === 'paragraph'
      ? gapLines
      : Math.max(0, gapLines - 1);
    for (let g = 0; g < extra; g++) blocks.push(emptyParagraph());
  }

  while (i < tokens.length) {
    const token = tokens[i];
    if (endType && token.type === endType) {
      return {blocks, nextIndex: i + 1};
    }

    switch (token.type) {
      case 'paragraph_open': {
        const inline = tokens[i + 1];
        const map = token.map;
        emitGap(map?.[0], 'paragraph');
        const splitLines = parseInlineTokens(inline?.children || [], {splitSoftbreaks: true});
        for (let lineIdx = 0; lineIdx < splitLines.length; lineIdx++) {
          let nodes = splitLines[lineIdx];
          if (topLevel && map && rawLines[map[0] + lineIdx] != null) {
            const lead = rawLines[map[0] + lineIdx].match(/^[ \t]+/)?.[0] || '';
            nodes = prependLeadSpaces(nodes, lead);
          }
          blocks.push(schema.nodes.paragraph.create(null, nodes));
        }
        if (map) cursorLine = map[1];
        prevType = 'paragraph';
        i += 3; // paragraph_open, inline, paragraph_close
        break;
      }

      case 'heading_open': {
        const inline = tokens[i + 1];
        const level = Number(token.tag.slice(1)) || 1;
        const map = token.map;
        emitGap(map?.[0], 'heading');
        const [nodes] = parseInlineTokens(inline?.children || [], {splitSoftbreaks: false});
        blocks.push(schema.nodes.heading.create({level}, nodes));
        if (map) cursorLine = map[1];
        prevType = 'heading';
        i += 3;
        break;
      }

      case 'fence': {
        const map = token.map;
        emitGap(map?.[0], 'code_block');
        const language = (token.info || '').trim();
        const fence = token.markup || '```';
        const content = token.content.endsWith('\n') ? token.content.slice(0, -1) : token.content;
        blocks.push(schema.nodes.code_block.create({language, fence}, content ? schema.text(content) : null));
        if (map) cursorLine = map[1];
        prevType = 'code_block';
        i += 1;
        break;
      }

      case 'hr': {
        const map = token.map;
        emitGap(map?.[0], 'horizontal_rule');
        blocks.push(schema.nodes.horizontal_rule.create());
        if (map) cursorLine = map[1];
        prevType = 'horizontal_rule';
        i += 1;
        break;
      }

      case 'html_block': {
        const map = token.map;
        emitGap(map?.[0], 'html_block');
        let raw = token.content.replace(/\n$/, '');
        let endLine = map?.[1];
        let nextIdx = i + 1;
        // Merge CommonMark type-6 HTML containers (e.g. <details>...</details>)
        // split across blank lines into a single intact html_block node.
        if (topLevel && map) {
          const openTag = /^\s*<([a-zA-Z][\w:-]*)(?:\s[^>]*)?>/.exec(raw);
          if (openTag && !raw.trimEnd().endsWith('/>')) {
            const tag = openTag[1].toLowerCase();
            const openRe = new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'gi');
            const closeRe = new RegExp(`</${tag}\\s*>`, 'gi');
            let balance = (raw.match(openRe)?.length || 0) - (raw.match(closeRe)?.length || 0);
            if (balance > 0) {
              for (let k = i + 1; k < tokens.length; k++) {
                if (tokens[k].type === 'html_block') {
                  balance += (tokens[k].content.match(openRe)?.length || 0)
                    - (tokens[k].content.match(closeRe)?.length || 0);
                  if (balance <= 0 && tokens[k].map) {
                    raw = rawLines.slice(map[0], tokens[k].map[1]).join('\n');
                    endLine = tokens[k].map[1];
                    nextIdx = k + 1;
                    break;
                  }
                }
              }
            }
          }
        }
        blocks.push(schema.nodes.html_block.create({raw}));
        if (endLine != null) cursorLine = endLine;
        prevType = 'html_block';
        i = nextIdx;
        break;
      }

      case 'blockquote_open': {
        const map = token.map;
        emitGap(map?.[0], 'blockquote');
        const inner = parseBlockStream(tokens, i + 1, 'blockquote_close', rawLines, false);
        const content = inner.blocks.length ? inner.blocks : [emptyParagraph()];
        blocks.push(schema.nodes.blockquote.create(null, content));
        if (map) cursorLine = map[1];
        prevType = 'blockquote';
        i = inner.nextIndex;
        break;
      }

      case 'bullet_list_open':
      case 'ordered_list_open': {
        const isOrdered = token.type === 'ordered_list_open';
        const closeType = isOrdered ? 'ordered_list_close' : 'bullet_list_close';
        const map = token.map;
        emitGap(map?.[0], isOrdered ? 'ordered_list' : 'bullet_list');
        const parsedItems = [];
        let tight = true;
        let j = i + 1;
        while (j < tokens.length && tokens[j].type !== closeType) {
          if (tokens[j].type === 'list_item_open') {
            const itemToken = tokens[j];
            const itemRes = parseBlockStream(tokens, j + 1, 'list_item_close', rawLines, false);
            // Detect loose list when markdown-it didn't hide inner paragraph tokens
            let itemHasInnerLoose = false;
            for (let k = j + 1; k < itemRes.nextIndex - 1; k++) {
              if (tokens[k].type === 'paragraph_open' && !tokens[k].hidden) tight = false;
            }
            const itemMap = itemToken.map;
            if (itemMap && itemRes.blocks.length > 1) {
              for (let k = j + 1; k < itemRes.nextIndex - 1; k++) {
                if (tokens[k].type === 'paragraph_open' && !tokens[k].hidden) itemHasInnerLoose = true;
              }
            }
            const itemBlocks = itemRes.blocks.length ? itemRes.blocks : [emptyParagraph()];
            const ensured = itemBlocks[0].type === schema.nodes.paragraph ? itemBlocks : [emptyParagraph(), ...itemBlocks];
            let explicitNumber = null;
            if (isOrdered && itemMap && rawLines[itemMap[0]] != null) {
              const numMatch = /^\s*(\d{1,9})[.)]/.exec(rawLines[itemMap[0]]);
              if (numMatch) explicitNumber = Number(numMatch[1]);
            }
            parsedItems.push({blocks: ensured, map: itemMap, explicitNumber, itemHasInnerLoose});
            j = itemRes.nextIndex;
          } else {
            j++;
          }
        }
        if (isOrdered) {
          const defaultOrder = token.attrGet('start') ? Number(token.attrGet('start')) || 1 : 1;
          const delimiter = token.markup === ')' ? ')' : '.';
          // Split restarted ordered lists (e.g. "14. ...\n\n1. ...") into separate <ol> blocks
          const groups = [];
          let currentGroup = [];
          let prevEndLine = null;
          let prevNum = null;
          for (const entry of parsedItems) {
            const hasGapBefore = prevEndLine != null && entry.map && (
              entry.map[0] > prevEndLine
              || (entry.map[0] > 0 && rawLines[entry.map[0] - 1]?.trim() === '')
            );
            if (currentGroup.length && hasGapBefore && prevNum != null && prevNum > 1 && entry.explicitNumber === 1) {
              groups.push(currentGroup);
              currentGroup = [];
            }
            currentGroup.push({...entry, hasGapBefore: currentGroup.length > 0 && hasGapBefore});
            if (entry.map) prevEndLine = entry.map[1];
            prevNum = entry.explicitNumber;
          }
          if (currentGroup.length) groups.push(currentGroup);
          for (let g = 0; g < groups.length; g++) {
            const group = groups[g];
            const groupOrder = g === 0 ? defaultOrder : (group[0].explicitNumber ?? 1);
            const groupTight = groups.length === 1
              ? tight
              : !group.some(entry => entry.hasGapBefore || entry.itemHasInnerLoose);
            const items = group.map(entry => schema.nodes.list_item.create(null, entry.blocks));
            blocks.push(schema.nodes.ordered_list.create({order: groupOrder, delimiter, tight: groupTight}, items));
            prevType = 'ordered_list';
          }
        } else {
          const marker = token.markup || '-';
          const allTasks = parsedItems.length > 0 && parsedItems.every(entry => detectTaskItem(entry.blocks) !== null);
          if (allTasks) {
            const items = parsedItems.map(entry => {
              const task = detectTaskItem(entry.blocks);
              return schema.nodes.task_item.create({checked: task.checked}, task.blocks);
            });
            blocks.push(schema.nodes.task_list.create({marker, tight}, items));
            prevType = 'task_list';
          } else {
            // Split runs of task items and plain items if mixed
            let runKind = null;
            let runItems = [];
            const flushRun = () => {
              if (!runItems.length) return;
              if (runKind === 'task') {
                blocks.push(schema.nodes.task_list.create({marker, tight}, runItems));
                prevType = 'task_list';
              } else {
                blocks.push(schema.nodes.bullet_list.create({marker, tight}, runItems));
                prevType = 'bullet_list';
              }
              runItems = [];
            };
            for (const entry of parsedItems) {
              const task = detectTaskItem(entry.blocks);
              const kind = task ? 'task' : 'bullet';
              if (runKind && runKind !== kind) flushRun();
              runKind = kind;
              runItems.push(task
                ? schema.nodes.task_item.create({checked: task.checked}, task.blocks)
                : schema.nodes.list_item.create(null, entry.blocks));
            }
            flushRun();
          }
        }
        if (map) {
          let endLine = map[1];
          if (topLevel) {
            while (endLine > map[0] && rawLines[endLine - 1]?.trim() === '') endLine--;
          }
          cursorLine = endLine;
        }
        i = j + 1;
        break;
      }

      case 'table_open': {
        const map = token.map;
        emitGap(map?.[0], 'table');
        let headRow = null;
        const bodyRows = [];
        let inHead = false;
        let currentCells = [];
        let j = i + 1;
        while (j < tokens.length && tokens[j].type !== 'table_close') {
          const t = tokens[j];
          if (t.type === 'thead_open') inHead = true;
          else if (t.type === 'thead_close') inHead = false;
          else if (t.type === 'tr_open') currentCells = [];
          else if (t.type === 'tr_close') {
            if (currentCells.length) {
              const row = schema.nodes.table_row.create(null, currentCells);
              if (inHead && !headRow) headRow = row;
              else bodyRows.push(row);
            }
          } else if (t.type === 'th_open' || t.type === 'td_open') {
            const align = parseCellAlign(t);
            const inline = tokens[j + 1];
            const [nodes] = parseInlineTokens(inline?.children || [], {splitSoftbreaks: false});
            const cellType = t.type === 'th_open' ? schema.nodes.table_header : schema.nodes.table_cell;
            currentCells.push(cellType.create({align}, nodes));
            j += 2; // skip inline + close
          }
          j++;
        }
        if (headRow) {
          const tableChildren = [schema.nodes.table_head.create(null, headRow)];
          if (bodyRows.length) tableChildren.push(schema.nodes.table_body.create(null, bodyRows));
          blocks.push(schema.nodes.table.create(null, tableChildren));
          prevType = 'table';
        }
        if (map) {
          let endLine = map[1];
          if (topLevel) {
            while (endLine > map[0] && rawLines[endLine - 1]?.trim() === '') endLine--;
          }
          cursorLine = endLine;
        }
        i = j + 1;
        break;
      }

      default:
        i++;
        break;
    }
  }

  return {blocks, nextIndex: i};
}

export function parseMarkdown(source) {
  const normalized = String(source || '').replace(/\r\n?/g, '\n');
  if (!normalized || normalized === '\n') {
    return schema.nodes.doc.create(null, [emptyParagraph()]);
  }
  const {frontmatter, body} = splitLeadingFrontmatter(normalized);
  const blocks = [];
  if (frontmatter !== null) {
    blocks.push(schema.nodes.frontmatter.create(null, frontmatter ? schema.text(frontmatter) : null));
  }
  const restBody = frontmatter !== null && body.startsWith('\n') ? body.slice(1) : body;
  if (restBody) {
    if (/^\n+$/.test(restBody)) {
      const count = Math.max(1, restBody.length - 1);
      for (let i = 0; i < count; i++) blocks.push(emptyParagraph());
    } else {
      const rawLines = restBody.replace(/\n$/, '').split('\n');
      const tokens = md.parse(restBody, {});
      const parsed = parseBlockStream(tokens, 0, null, rawLines, true);
      blocks.push(...parsed.blocks);
    }
  }
  if (!blocks.length) blocks.push(emptyParagraph());
  return schema.nodes.doc.create(null, blocks);
}

// --- Markdown Serialization ---

function hasPairedBackticks(text) {
  const runs = [...text.matchAll(/`+/g)].map(m => m[0].length);
  if (runs.length < 2) return false;
  const seen = new Set();
  for (const len of runs) {
    if (seen.has(len)) return true;
    seen.add(len);
  }
  return false;
}

function escapeMarkdownText(text, {inTable = false, atLineStart = false} = {}) {
  let out = text.replace(/([\\\[\]])/g, '\\$1');
  if (hasPairedBackticks(out)) {
    out = out.replace(/`/g, '\\`');
  } else if (atLineStart && /^[ \t]{0,3}`{3,}/.test(out)) {
    out = out.replace(/^([ \t]{0,3})(`)/, '$1\\$2');
  }
  out = out.replace(/\*/g, '\\*');
  out = out.replace(/_+/g, (match, offset, str) => {
    const prev = str.slice(0, offset);
    const next = str.slice(offset + match.length);
    if (/[\p{L}\p{N}]$/u.test(prev) && /^[\p{L}\p{N}]/u.test(next)) return match;
    return match.replace(/_/g, '\\_');
  });
  out = out.replace(/~~/g, '\\~\\~');
  out = out.replace(/<(?=[a-zA-Z/?!])/g, '\\<');
  if (inTable) out = out.replace(/\|/g, '\\|');
  if (atLineStart) {
    out = out.replace(/^([ \t]{0,3})(#{1,6})(?=[ \t]|$)/, '$1\\$2');
    out = out.replace(/^([ \t]{0,3})>/, '$1\\>');
    out = out.replace(/^([ \t]{0,3})([-*+])([ \t])/, '$1\\$2$3');
    out = out.replace(/^([ \t]{0,3})(\d{1,9})([.)])([ \t])/, '$1$2\\$3$4');
    out = out.replace(/^([ \t]{0,3})(~{3,})/, '$1\\$2');
  }
  return out;
}

function serializeInlineCode(text, {inTable = false} = {}) {
  const value = inTable ? text.replace(/\|/g, '\\|') : text;
  let longest = 0;
  for (const match of value.matchAll(/`+/g)) {
    if (match[0].length > longest) longest = match[0].length;
  }
  const delim = '`'.repeat(longest + 1);
  const needsSpace = value.startsWith('`') || value.endsWith('`') || (value.startsWith(' ') && value.endsWith(' ') && /[^ ]/.test(value));
  return needsSpace ? `${delim} ${value} ${delim}` : `${delim}${value}${delim}`;
}

function serializeInline(parent, {inTable = false, inHeading = false} = {}) {
  let result = '';
  const active = [];

  function openMark(mark) {
    switch (mark.type.name) {
      case 'strong': return '**';
      case 'em': return '*';
      case 'strike': return '~~';
      case 'link': return '[';
      default: return '';
    }
  }

  function closeMark(mark) {
    switch (mark.type.name) {
      case 'strong': return '**';
      case 'em': return '*';
      case 'strike': return '~~';
      case 'link': {
        const href = mark.attrs.href || '';
        const title = mark.attrs.title ? ` "${mark.attrs.title.replace(/"/g, '\\"')}"` : '';
        return `](${href}${title})`;
      }
      default: return '';
    }
  }

  function syncMarks(nextMarks) {
    const filtered = nextMarks.filter(m => m.type.name !== 'code');
    let keep = 0;
    while (keep < active.length && keep < filtered.length && active[keep].eq(filtered[keep])) keep++;
    while (active.length > keep) {
      result += closeMark(active.pop());
    }
    for (let i = keep; i < filtered.length; i++) {
      result += openMark(filtered[i]);
      active.push(filtered[i]);
    }
  }

  parent.forEach((child, _offset, index) => {
    const isCode = child.isText && child.marks.some(m => m.type.name === 'code');
    if (isCode) {
      syncMarks([]);
      result += serializeInlineCode(child.text, {inTable});
      return;
    }
    syncMarks(child.marks);
    if (child.isText) {
      result += escapeMarkdownText(child.text, {
        inTable,
        atLineStart: !inTable && !inHeading && index === 0 && active.length === 0 && result.length === 0,
      });
    } else if (child.type.name === 'image') {
      const alt = (child.attrs.alt || '').replace(/([\\[\]])/g, '\\$1');
      const src = child.attrs.src || '';
      const title = child.attrs.title ? ` "${child.attrs.title.replace(/"/g, '\\"')}"` : '';
      result += `![${alt}](${src}${title})`;
    } else if (child.type.name === 'hard_break') {
      result += inTable ? '<br>' : '  \n';
    } else if (child.type.name === 'html_inline') {
      result += child.attrs.raw || '';
    }
  });
  syncMarks([]);
  return result;
}

function codeFenceFor(body, language, storedFence) {
  const fenceChar = storedFence?.startsWith('~') || language.includes('`') ? '~' : '`';
  const storedLen = storedFence && storedFence[0] === fenceChar ? storedFence.length : 3;
  const runRe = fenceChar === '`' ? /^`+$/ : /^~+$/;
  let longest = 0;
  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (runRe.test(trimmed) && trimmed.length > longest) longest = trimmed.length;
  }
  return fenceChar.repeat(Math.max(3, storedLen, longest + 1));
}

function indentLines(text, firstPrefix, restPrefix) {
  const lines = text.split('\n');
  return lines.map((line, idx) => {
    if (idx === 0) return firstPrefix + line;
    return line ? restPrefix + line : '';
  }).join('\n');
}

function serializeBlocks(container, {topLevel = false, tightList = false} = {}) {
  const children = [];
  container.forEach(child => children.push(child));
  if (!children.length) return '';

  let leadingEmpty = 0;
  if (topLevel) {
    while (
      leadingEmpty < children.length
      && children[leadingEmpty].type.name === 'paragraph'
      && children[leadingEmpty].content.size === 0
    ) {
      leadingEmpty++;
    }
    if (leadingEmpty === children.length) {
      return leadingEmpty <= 1 ? '' : '\n'.repeat(leadingEmpty);
    }
  }

  let out = '';
  let startIdx = 0;
  if (topLevel && leadingEmpty > 0 && children[leadingEmpty].type.name !== 'paragraph') {
    out += '\n'.repeat(leadingEmpty);
    startIdx = leadingEmpty;
  }

  const isListChild = !topLevel && (
    container.type?.name === 'list_item' || container.type?.name === 'task_item'
  );
  for (let i = startIdx; i < children.length; i++) {
    const node = children[i];
    if (
      isListChild
      && i === children.length - 1
      && i > startIdx
      && node.type.name === 'paragraph'
      && node.content.size === 0
      && children[i - 1].type.name === 'code_block'
    ) {
      continue;
    }
    if (i > startIdx) {
      const prev = children[i - 1];
      const bothParagraph = prev.type.name === 'paragraph' && node.type.name === 'paragraph';
      const isNestedSublist = isListChild
        && prev.type.name === 'paragraph'
        && (node.type.name === 'bullet_list' || node.type.name === 'ordered_list' || node.type.name === 'task_list');
      let afterBlockEmptyRun = false;
      if (topLevel && prev.type.name === 'paragraph' && prev.content.size === 0 && node.type.name !== 'paragraph') {
        let k = i - 1;
        while (k >= startIdx && children[k].type.name === 'paragraph' && children[k].content.size === 0) k--;
        if (k >= startIdx && children[k].type.name !== 'paragraph') afterBlockEmptyRun = true;
      }
      if (bothParagraph || tightList || isNestedSublist || afterBlockEmptyRun) {
        out += '\n';
      } else {
        out += '\n\n';
      }
    }
    out += serializeBlock(node);
  }
  return out;
}

function serializeBlock(node) {
  switch (node.type.name) {
    case 'paragraph':
      return serializeInline(node);

    case 'heading': {
      const content = serializeInline(node, {inHeading: true});
      return '#'.repeat(node.attrs.level) + ' ' + content;
    }

    case 'horizontal_rule':
      return '---';

    case 'code_block': {
      const lang = (node.attrs.language || '').trim();
      const body = node.textContent;
      const fence = codeFenceFor(body, lang, node.attrs.fence);
      if (!body) return `${fence}${lang}\n\n${fence}`;
      return `${fence}${lang}\n${body}\n${fence}`;
    }

    case 'frontmatter': {
      const body = node.textContent;
      return `---\n${body}\n---`;
    }

    case 'html_block':
      return node.attrs.raw || '';

    case 'blockquote': {
      const inner = serializeBlocks(node);
      return inner.split('\n').map(line => line ? '> ' + line : '>').join('\n');
    }

    case 'bullet_list': {
      const marker = node.attrs.marker || '-';
      const tight = node.attrs.tight !== false;
      const items = [];
      node.forEach(item => {
        const inner = serializeBlocks(item, {tightList: tight});
        items.push(indentLines(inner, `${marker} `, '  '));
      });
      return items.join(tight ? '\n' : '\n\n');
    }

    case 'ordered_list': {
      const start = node.attrs.order ?? 1;
      const delimiter = node.attrs.delimiter || '.';
      const tight = node.attrs.tight !== false;
      const items = [];
      node.forEach((item, _off, index) => {
        const prefix = `${start + index}${delimiter} `;
        const rest = ' '.repeat(prefix.length);
        const inner = serializeBlocks(item, {tightList: tight});
        items.push(indentLines(inner, prefix, rest));
      });
      return items.join(tight ? '\n' : '\n\n');
    }

    case 'task_list': {
      const marker = node.attrs.marker || '-';
      const tight = node.attrs.tight !== false;
      const items = [];
      node.forEach(item => {
        const box = item.attrs.checked ? '[x]' : '[ ]';
        const inner = serializeBlocks(item, {tightList: tight});
        items.push(indentLines(inner, `${marker} ${box} `, '  '));
      });
      return items.join(tight ? '\n' : '\n\n');
    }

    case 'table':
      return serializeTable(node);

    default:
      return node.textContent;
  }
}

function serializeTable(tableNode) {
  const head = tableNode.firstChild;
  const headerRow = head?.firstChild;
  if (!headerRow) return '';
  const aligns = [];
  const headCells = [];
  headerRow.forEach(cell => {
    aligns.push(cell.attrs.align || null);
    headCells.push(serializeInline(cell, {inTable: true}));
  });
  const lines = [];
  lines.push('| ' + headCells.join(' | ') + ' |');
  lines.push('| ' + aligns.map(align => {
    if (align === 'left') return ':---';
    if (align === 'center') return ':---:';
    if (align === 'right') return '---:';
    return '---';
  }).join(' | ') + ' |');
  const body = tableNode.childCount > 1 ? tableNode.child(1) : null;
  if (body) {
    body.forEach(row => {
      const cells = [];
      row.forEach(cell => cells.push(serializeInline(cell, {inTable: true})));
      while (cells.length < aligns.length) cells.push('');
      lines.push('| ' + cells.slice(0, aligns.length).join(' | ') + ' |');
    });
  }
  return lines.join('\n');
}

export function serializeMarkdown(doc) {
  if (doc.childCount === 1 && doc.firstChild.type.name === 'paragraph' && doc.firstChild.content.size === 0) {
    return '';
  }
  const result = serializeBlocks(doc, {topLevel: true});
  if (!result) return '';
  return result.endsWith('\n') ? result : result + '\n';
}

export function parseInlineMarkdown(text) {
  const tokens = md.parseInline(text, {});
  const [nodes] = parseInlineTokens(tokens[0]?.children || [], {splitSoftbreaks: false});
  return nodes;
}
