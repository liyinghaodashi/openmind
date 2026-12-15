import test from 'node:test';
import assert from 'node:assert/strict';
import {render} from '../src/vendor/pele/pele.js';

function box(svg,id){
  const match=svg.match(new RegExp(`data-id="${id}" transform="translate\\([^,]+,([^)]*)\\)"><rect [^>]*width="([^"]+)" height="([^"]+)"`));
  assert.ok(match,id);
  const [y,width,height]=match.slice(1).map(Number);
  return {y,width,height};
}

test('单列中间的复合块增高时，上下短文字行保持自然高度',()=>{
  const diagram=nodes=>render(`block\ncolumns 1\nA["启动壳"]\nblock:g\ncolumns 1\n${nodes}\nend\nF`);
  const small=diagram('B'),large=diagram('B C D E');
  for(const id of ['A','F'])assert.equal(box(large.svg,id).height,box(small.svg,id).height);
  assert.ok(large.height>small.height);
  assert.equal(box(large.svg,'F').y-box(small.svg,'F').y,large.height-small.height);
});

test('跨列节点与多行文字分别定高，同排矩形对齐且连线起点贴边',()=>{
  const {svg}=render('block-beta\ncolumns 2\nA:2 B C["一\n二\n三"]\nA --> B');
  const [a,b,c]=['A','B','C'].map(id=>box(svg,id));
  assert.ok(a.width>b.width&&a.height<b.height);
  assert.equal(b.height,c.height);
  assert.equal(b.y,c.y);
  assert.equal(Number(svg.match(/class="pele-edge"[^>]*><path d="M[^,]+,([\d.]+)/)[1]),a.y+a.height/2);
});
