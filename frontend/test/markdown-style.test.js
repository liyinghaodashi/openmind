import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('../styles/markdown.css',import.meta.url),'utf8');

test('Markdown 表格和代码块使用应用定义的背景变量',()=>{
  assert.match(css,/--markdown-background:\s*var\(--color-surface\)/);
  assert.match(css,/--markdown-block-background:\s*var\(--color-gray-247\)/);
  assert.doesNotMatch(css,/--markdown-table-alt-background/);
  assert.doesNotMatch(css,/tbody tr:nth-child/);
  assert.doesNotMatch(css,/\.pm-html-preview tr:nth-child/);
  assert.doesNotMatch(css,/\.vditor-/);
  assert.match(css,/#markdown-editor \.pm-editor pre\{[^}]*background:var\(--markdown-block-background\)/);
  assert.match(css,/#markdown-editor \.pm-editor table\{[^}]*background:var\(--markdown-background\)/);
  assert.match(css,/#markdown-editor \.pm-editor table tr\{[^}]*background-color:var\(--color-transparent\)/);
  assert.match(css,/#markdown-editor \.pm-editor thead tr\{[^}]*background-color:var\(--markdown-block-background\)/);
  assert.match(css,/#markdown-editor \.pm-editor tbody tr\{[^}]*background-color:var\(--markdown-background\)/);
  assert.match(css,/#markdown-editor \.pm-editor th\{[^}]*text-align:left/);
  assert.match(css,/#markdown-editor \.pm-editor th\[align="center" i\]\{text-align:center\}/);
  assert.match(css,/#markdown-editor \.pm-editor th\[align="right" i\]\{text-align:right\}/);
  assert.match(css,/#markdown-editor \[data-type="html-block"\]>\.pm-html-preview th\{[^}]*text-align:left/);
  assert.match(css,/#markdown-editor \[data-type="html-block"\]>\.pm-html-preview th\[align="center" i\]\{text-align:center\}/);
  assert.match(css,/#markdown-editor \[data-type="html-block"\]>\.pm-html-preview th\[align="right" i\]\{text-align:right\}/);
  assert.match(css,/#markdown-editor \[data-type="html-block"\]>\.pm-html-preview tr\{background:var\(--markdown-background\)\}/);
});

test('Markdown 代码块与 HTML 块内 pre 超长内容自动换行且不出现横向滚动条',()=>{
  assert.match(css,/#markdown-editor \.pm-editor pre\{[^}]*white-space:pre-wrap;[^}]*overflow-wrap:anywhere/);
  assert.doesNotMatch(css,/#markdown-editor \.pm-editor pre\{[^}]*overflow-x:auto/);
  assert.match(css,/#markdown-editor \.pm-editor pre code\{[^}]*white-space:inherit/);
  assert.match(css,/#markdown-editor \[data-type="html-block"\]>\.pm-html-preview pre\{[^}]*white-space:pre-wrap;[^}]*overflow-wrap:anywhere/);
  assert.doesNotMatch(css,/#markdown-editor \[data-type="html-block"\]>\.pm-html-preview pre\{[^}]*overflow:auto/);
});
