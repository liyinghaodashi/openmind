import {stylesheetText} from '../ui/colors.js';
import {layoutTree} from './layout.js';
import {styleDepth, colorTint, labelColor, edgePath} from './styles/processon/renderer.js';
import {openMindViewer} from './html-viewer.js';

export function createMindHtml(map, title) {
  const first = map.layout?.positions[0];
  if (!first) throw new Error('当前没有可导出的节点。');
  const mainMark = map.canvas.classList.contains('mind-main-node-mark');
  const secondMark = map.canvas.classList.contains('mind-second-node-mark');
  const collapsed = [];
  function snapshot(node, depth, inheritedColor) {
    const color = node.color || inheritedColor;
    const size = map.measure(node.label || '空节点', depth, node);
    const level = styleDepth(node, depth);
    if (map.collapsed.has(node.id)) collapsed.push(node.id);
    return {
      id: node.id, label: size.displayLabel ?? node.label, width: size.width, height: size.height,
      appearance: level === 0 ? 'root' : level === 1 ? 'branch' : 'leaf',
      rootGap: mainMark && depth === 0 ? 64 : 30,
      labelColor: labelColor(node.label),
      color, tint: level <= 1 ? colorTint(color) : '',
      children: node.children.map(child => snapshot(child, depth + 1, color))
    };
  }
  const root = map.viewRoot.kind === 'file'
    ? {kind: 'file', rootGap: mainMark ? 64 : 30, children: map.viewRoot.children.map(node => snapshot(node, 0, ''))}
    : snapshot(map.viewRoot, first.depth, first.effectiveColor);
  const data = JSON.stringify({root, collapsed, scale: map.scale}).replaceAll('<', '\\u003c');
  const doc = map.canvas.ownerDocument;
  const css = stylesheetText('/styles/colors.css', doc) + '\n' + stylesheetText('/src/mind/styles/processon/style.css', doc);
  const safeTitle = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeTitle}</title><style>
${css}
@font-face{font-family:LocalUI;src:local("SF Pro Text")}
*{box-sizing:border-box}
body{margin:0;font-family:LocalUI,-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;font-synthesis:none}
main{display:grid;place-items:center;min-width:100%;width:max-content;min-height:100vh;padding:32px;overflow:clip;touch-action:none;cursor:grab}
main.panning,main.panning .mind-node{cursor:grabbing}
#sheet{position:relative;overflow:hidden}
.mind-node:focus-visible{outline:2px solid var(--color-gray-85);outline-offset:2px}
#menu{position:fixed;z-index:1;padding:5px;min-width:150px;background:var(--color-surface);border:1px solid var(--color-gray-229);border-radius:9px;box-shadow:0 8px 30px var(--color-shadow-34)}
#menu button{display:block;width:100%;padding:9px 12px;text-align:left;border:0;border-radius:5px;background:var(--color-surface);color:var(--color-node-text);font:inherit;font-size:13px}
#menu button:hover,#menu button:focus{background:var(--color-gray-238);outline:0}
</style></head><body><main class="canvas${mainMark ? ' mind-main-node-mark' : ''}${secondMark ? ' mind-second-node-mark' : ''}" aria-label="只读思维导图">
<div id="sheet"><div class="scene"><svg class="edges" aria-hidden="true"></svg><div id="nodes"></div></div></div></main>
<div id="menu" role="menu" aria-label="画布操作" hidden></div>
<script type="application/json" id="map-data">${data}</script>
<script>(${openMindViewer})(JSON.parse(document.getElementById('map-data').textContent), ${layoutTree}, ${edgePath});</script>
</body></html>`;
}
