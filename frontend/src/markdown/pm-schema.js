import {Schema} from '../vendor/prosemirror/prosemirror.js';

export function normalizeAlign(value) {
  const align = String(value || '').trim().toLowerCase();
  return align === 'left' || align === 'center' || align === 'right' ? align : null;
}

export const markdownSchema = new Schema({
  nodes: {
    doc: {
      content: 'block+',
    },
    paragraph: {
      content: 'inline*',
      group: 'block',
      parseDOM: [{tag: 'p'}],
      toDOM() {
        return ['p', 0];
      },
    },
    heading: {
      attrs: {level: {default: 1}},
      content: 'inline*',
      group: 'block',
      defining: true,
      parseDOM: [1, 2, 3, 4, 5, 6].map(level => ({tag: 'h' + level, attrs: {level}})),
      toDOM(node) {
        return ['h' + node.attrs.level, 0];
      },
    },
    blockquote: {
      content: 'block+',
      group: 'block',
      defining: true,
      parseDOM: [{tag: 'blockquote'}],
      toDOM() {
        return ['blockquote', 0];
      },
    },
    horizontal_rule: {
      group: 'block',
      parseDOM: [{tag: 'hr'}],
      toDOM() {
        return ['hr'];
      },
    },
    code_block: {
      content: 'text*',
      marks: '',
      group: 'block',
      code: true,
      defining: true,
      isolating: true,
      attrs: {
        language: {default: ''},
        fence: {default: '```'},
      },
      parseDOM: [{
        tag: 'pre',
        preserveWhitespace: 'full',
        getAttrs(dom) {
          const code = dom.querySelector('code');
          const match = code?.className.match(/\blanguage-([^\s]+)/);
          return {
            language: match ? match[1] : '',
            fence: dom.dataset?.fence || '```',
          };
        },
      }],
      toDOM(node) {
        const cls = node.attrs.language ? {class: 'language-' + node.attrs.language} : {};
        return ['div', {'data-type': 'code-block', class: 'pm-code-block'}, ['pre', ['code', cls, 0]]];
      },
    },
    frontmatter: {
      content: 'text*',
      marks: '',
      group: 'block',
      code: true,
      defining: true,
      isolating: true,
      parseDOM: [{
        tag: 'div[data-type="yaml-front-matter"]',
        preserveWhitespace: 'full',
      }],
      toDOM() {
        return [
          'div',
          {class: 'pm-frontmatter', 'data-type': 'yaml-front-matter'},
          ['pre', ['code', {'data-type': 'yaml-front-matter'}, 0]],
        ];
      },
    },
    html_block: {
      group: 'block',
      atom: true,
      selectable: true,
      attrs: {raw: {default: ''}},
      parseDOM: [{
        tag: 'div[data-type="html-block"]',
        getAttrs: dom => ({raw: dom.getAttribute('data-raw') || ''}),
      }],
      toDOM(node) {
        return ['div', {class: 'pm-html-block', 'data-type': 'html-block', 'data-raw': node.attrs.raw}];
      },
    },
    bullet_list: {
      content: 'list_item+',
      group: 'block',
      attrs: {
        marker: {default: '-'},
        tight: {default: true},
      },
      parseDOM: [{
        tag: 'ul:not(.pm-task-list)',
        getAttrs: dom => ({
          marker: dom.dataset?.marker || '-',
          tight: !dom.classList.contains('pm-loose-list'),
        }),
      }],
      toDOM(node) {
        const attrs = {};
        if (node.attrs.marker && node.attrs.marker !== '-') attrs['data-marker'] = node.attrs.marker;
        if (!node.attrs.tight) attrs.class = 'pm-loose-list';
        return ['ul', attrs, 0];
      },
    },
    ordered_list: {
      content: 'list_item+',
      group: 'block',
      attrs: {
        order: {default: 1},
        delimiter: {default: '.'},
        tight: {default: true},
      },
      parseDOM: [{
        tag: 'ol',
        getAttrs: dom => ({
          order: dom.hasAttribute('start') ? Number(dom.getAttribute('start')) || 1 : 1,
          delimiter: dom.dataset?.delimiter || '.',
          tight: !dom.classList.contains('pm-loose-list'),
        }),
      }],
      toDOM(node) {
        const attrs = {};
        if (node.attrs.order !== 1) attrs.start = node.attrs.order;
        if (node.attrs.delimiter && node.attrs.delimiter !== '.') attrs['data-delimiter'] = node.attrs.delimiter;
        if (!node.attrs.tight) attrs.class = 'pm-loose-list';
        return ['ol', attrs, 0];
      },
    },
    list_item: {
      content: 'paragraph block*',
      defining: true,
      parseDOM: [{tag: 'li:not(.pm-task-item)'}],
      toDOM() {
        return ['li', 0];
      },
    },
    task_list: {
      content: 'task_item+',
      group: 'block',
      attrs: {
        marker: {default: '-'},
        tight: {default: true},
      },
      parseDOM: [{
        tag: 'ul.pm-task-list',
        getAttrs: dom => ({
          marker: dom.dataset?.marker || '-',
          tight: !dom.classList.contains('pm-loose-list'),
        }),
      }],
      toDOM(node) {
        const attrs = {class: node.attrs.tight ? 'pm-task-list' : 'pm-task-list pm-loose-list'};
        if (node.attrs.marker && node.attrs.marker !== '-') attrs['data-marker'] = node.attrs.marker;
        return ['ul', attrs, 0];
      },
    },
    task_item: {
      content: 'paragraph block*',
      defining: true,
      attrs: {checked: {default: false}},
      parseDOM: [{
        tag: 'li.pm-task-item',
        getAttrs: dom => ({checked: !!dom.querySelector('input[type="checkbox"]')?.checked}),
      }],
      toDOM(node) {
        return ['li', {class: 'pm-task-item', 'data-checked': String(node.attrs.checked)}, 0];
      },
    },
    table: {
      content: 'table_head table_body?',
      group: 'block',
      isolating: true,
      allowGapCursor: false,
      parseDOM: [{tag: 'table'}],
      toDOM() {
        return ['table', 0];
      },
    },
    table_head: {
      content: 'table_row',
      isolating: true,
      allowGapCursor: false,
      parseDOM: [{tag: 'thead'}],
      toDOM() {
        return ['thead', 0];
      },
    },
    table_body: {
      content: 'table_row+',
      isolating: true,
      allowGapCursor: false,
      parseDOM: [{tag: 'tbody'}],
      toDOM() {
        return ['tbody', 0];
      },
    },
    table_row: {
      content: '(table_header | table_cell)+',
      allowGapCursor: false,
      parseDOM: [{tag: 'tr'}],
      toDOM() {
        return ['tr', 0];
      },
    },
    table_header: {
      content: 'inline*',
      attrs: {align: {default: null}},
      isolating: true,
      parseDOM: [{
        tag: 'th',
        getAttrs: dom => ({align: normalizeAlign(dom.getAttribute('align') || dom.style?.textAlign)}),
      }],
      toDOM(node) {
        return ['th', node.attrs.align ? {align: node.attrs.align} : {}, 0];
      },
    },
    table_cell: {
      content: 'inline*',
      attrs: {align: {default: null}},
      isolating: true,
      parseDOM: [{
        tag: 'td',
        getAttrs: dom => ({align: normalizeAlign(dom.getAttribute('align') || dom.style?.textAlign)}),
      }],
      toDOM(node) {
        return ['td', node.attrs.align ? {align: node.attrs.align} : {}, 0];
      },
    },
    text: {
      group: 'inline',
    },
    image: {
      inline: true,
      group: 'inline',
      atom: true,
      draggable: true,
      attrs: {
        src: {default: ''},
        alt: {default: ''},
        title: {default: null},
      },
      parseDOM: [{
        tag: 'img[src]',
        getAttrs: dom => ({
          src: dom.getAttribute('data-src') || dom.getAttribute('src') || '',
          alt: dom.getAttribute('alt') || '',
          title: dom.getAttribute('title') || null,
        }),
      }],
      toDOM(node) {
        const attrs = {src: node.attrs.src, alt: node.attrs.alt || ''};
        if (node.attrs.title) attrs.title = node.attrs.title;
        return ['span', {class: 'pm-image', 'data-type': 'img'}, ['img', attrs]];
      },
    },
    hard_break: {
      inline: true,
      group: 'inline',
      selectable: false,
      parseDOM: [{
        tag: 'br',
        getAttrs(dom) {
          if (dom.classList?.contains('ProseMirror-trailingBreak')) return false;
          if (!dom.nextSibling && dom.parentElement?.matches('p,h1,h2,h3,h4,h5,h6,li,div,td,th')) {
            return false;
          }
          return null;
        },
      }],
      toDOM() {
        return ['br'];
      },
    },
    html_inline: {
      inline: true,
      group: 'inline',
      atom: true,
      attrs: {raw: {default: ''}},
      parseDOM: [{
        tag: 'span.pm-html-inline',
        getAttrs: dom => ({raw: dom.getAttribute('data-raw') || ''}),
      }],
      toDOM(node) {
        return ['span', {class: 'pm-html-inline', 'data-raw': node.attrs.raw}];
      },
    },
  },
  marks: {
    link: {
      attrs: {
        href: {default: ''},
        title: {default: null},
      },
      inclusive: false,
      parseDOM: [{
        tag: 'a[href]',
        getAttrs: dom => ({
          href: dom.getAttribute('href') || '',
          title: dom.getAttribute('title') || null,
        }),
      }],
      toDOM(mark) {
        const attrs = {href: mark.attrs.href, class: 'pm-link'};
        if (mark.attrs.title) attrs.title = mark.attrs.title;
        return ['a', attrs, 0];
      },
    },
    em: {
      parseDOM: [{tag: 'em'}, {tag: 'i'}, {style: 'font-style=italic'}],
      toDOM() {
        return ['em', 0];
      },
    },
    strong: {
      parseDOM: [
        {tag: 'strong'},
        {tag: 'b', getAttrs: node => node.style?.fontWeight !== 'normal' && null},
        {style: 'font-weight=400', clearMark: m => m.type.name === 'strong'},
        {style: 'font-weight', getAttrs: value => /^(bold(er)?|[5-9]\d{2,})$/.test(value) && null},
      ],
      toDOM() {
        return ['strong', 0];
      },
    },
    strike: {
      parseDOM: [{tag: 's'}, {tag: 'del'}, {tag: 'strike'}],
      toDOM() {
        return ['s', 0];
      },
    },
    code: {
      excludes: '_',
      code: true,
      inclusive: false,
      parseDOM: [{tag: 'code'}],
      toDOM() {
        return ['code', 0];
      },
    },
  },
});
