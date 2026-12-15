import test from 'node:test';
import assert from 'node:assert/strict';
import {render} from '../src/vendor/pele/pele.js';

function edgePath(direction, graph, edgeId) {
  const {svg} = render('flowchart ' + direction + '\n' + graph, {
    config: {flowchart: {curve: 'linear', rankSpacing: 68, nodeSpacing: 30}}
  });
  const path = svg.match(new RegExp('class="pele-edge" data-id="' + edgeId + '"><path d="([^"]+)"'));
  assert.ok(path, '应绘制连线 ' + edgeId);
  return path[1];
}

for (const direction of ['LR', 'RL', 'TD', 'BT']) {
  test(direction + ' 跨层汇入时在空隙内直连，遇到中间节点时绕行', () => {
    const open = edgePath(direction, 'A --> B --> C --> D\nX --> Y --> D', 'L_Y_D_0');
    assert.match(open, /^M[^A-Z]+L[^A-Z]+$/);
    const blocked = edgePath(direction, 'A --> B --> C --> D\nA --> M --> D\nA --> D', 'L_A_D_0');
    assert.ok(blocked.split('L').length > 2, '直连会穿过 M，应保留绕行');
  });
}
