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

test('import 标签移开后，先处理的跨层连线也能直连', () => {
  const graph = `home-BOM --> server-jar
server-jar --> product-BOM
server-jar --> dependencies-BOM
product-BOM --> infra
product-BOM --> system
product-BOM --> 业务-1
product-BOM --> 业务二
product-BOM -->|import| dependencies-BOM
dependencies-BOM --> spring
dependencies-BOM --> mybatis
dependencies-BOM --> x[......]`;
  assert.match(edgePath('TD', graph, 'L_server-jar_dependencies-BOM_0'), /^M[^A-Z]+L[^A-Z]+$/);
});
