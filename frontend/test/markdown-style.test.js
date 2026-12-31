import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('../styles/markdown.css',import.meta.url),'utf8');

test('Markdown 表格和代码块使用应用定义的背景变量',()=>{
  assert.match(css,/--markdown-background:\s*var\(--color-surface\)/);
  assert.match(css,/--markdown-block-background:\s*var\(--color-gray-247\)/);
  assert.doesNotMatch(css,/--markdown-table-alt-background/);
  assert.doesNotMatch(css,/tbody tr:nth-child/);
  assert.doesNotMatch(css,/\.vditor-ir__preview tr:nth-child/);
  assert.match(css,/#markdown-editor \.vditor-reset pre\{[^}]*background:var\(--markdown-block-background\)/);
  assert.match(css,/#markdown-editor \.vditor-reset table\{[^}]*background:var\(--markdown-background\)/);
  assert.match(css,/#markdown-editor \.vditor-reset table tr\{[^}]*background-color:var\(--color-transparent\)/);
  assert.match(css,/#markdown-editor \.vditor-reset thead tr\{[^}]*background-color:var\(--markdown-block-background\)/);
  assert.match(css,/#markdown-editor \.vditor-reset tbody tr\{[^}]*background-color:var\(--markdown-background\)/);
  assert.match(css,/#markdown-editor \.vditor-reset th\{[^}]*text-align:left/);
  assert.match(css,/#markdown-editor \.vditor-reset th\[align="center" i\]\{text-align:center\}/);
  assert.match(css,/#markdown-editor \.vditor-reset th\[align="right" i\]\{text-align:right\}/);
  assert.match(css,/#markdown-editor \.vditor-ir__node\[data-type="html-block"\]>\.vditor-ir__preview th\{[^}]*text-align:left/);
  assert.match(css,/#markdown-editor \.vditor-ir__node\[data-type="html-block"\]>\.vditor-ir__preview th\[align="center" i\]\{text-align:center\}/);
  assert.match(css,/#markdown-editor \.vditor-ir__node\[data-type="html-block"\]>\.vditor-ir__preview th\[align="right" i\]\{text-align:right\}/);
  assert.match(css,/#markdown-editor \.vditor-ir__node\[data-type="html-block"\]>\.vditor-ir__preview tr\{background:var\(--markdown-background\)\}/);
});
