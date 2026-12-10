import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const root = new URL('../', import.meta.url);

function* applicationFiles(directory) {
  for (const entry of readdirSync(new URL(directory, root), {withFileTypes: true})) {
    const path = directory + entry.name;
    if (entry.isDirectory() && entry.name !== 'vendor') yield* applicationFiles(path + '/');
    if (entry.isFile() && /\.(css|html|js)$/.test(path)) yield path;
  }
}

test('应用样式和渲染代码共用 colors.css 中的颜色', () => {
  const palette = readFileSync(new URL('styles/colors.css', root), 'utf8');
  const tokens = new Set([...palette.matchAll(/(--color-[\w-]+)\s*:/g)].map(match => match[1]));
  for (const path of ['index.html', ...applicationFiles('styles/'), ...applicationFiles('src/')]) {
    if (path === 'styles/colors.css') continue;
    const source = readFileSync(new URL(path, root), 'utf8');
    assert.doesNotMatch(source, /#[\da-f]{3,4}\b|#[\da-f]{6}(?:[\da-f]{2})?\b|\b(?:rgba?|hsla?)\(\s*\d/i, path);
    for (const [token] of source.matchAll(/--color-[\w-]+/g)) {
      assert.ok(tokens.has(token), path + ' 引用了未定义的 ' + token);
    }
  }
});
