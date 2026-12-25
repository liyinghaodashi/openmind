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

for (const direction of ['LR', 'RL']) {
  for (const count of [2, 3]) {
    test(direction + ' 分区内 ' + count + ' 路汇入时文字后保留直线再转折', () => {
      const sources = ['A', 'B', 'C'].slice(0, count);
      const links = sources.map(id => id + ' -->|共享文件夹（SMB）| D').join('\n');
      const graph = 'subgraph raw[原料]\n' + links + '\nend';
      const {svg} = render('flowchart ' + direction + '\n' + graph, {
        config: {flowchart: {curve: 'linear', rankSpacing: 68, nodeSpacing: 30}}
      });
      const labels = [...svg.matchAll(/class="pele-edge-label" data-id="L_\w_D_0"><rect x="([\d.]+)" y="[^"]+" width="([\d.]+)"/g)];
      assert.equal(labels.length, count);
      assert.equal(new Set(labels.map(label => label[1])).size, 1);
      const sign = direction === 'LR' ? 1 : -1;
      const left = Number(labels[0][1]), right = left + Number(labels[0][2]);
      for (const id of [sources[0], sources.at(-1)]) {
        const path = edgePath(direction, graph, 'L_' + id + '_D_0');
        const [start, bend, tip] = path.slice(1).split('L').map(pair => pair.split(',').map(Number));
        assert.equal(start[1], bend[1]);
        assert.ok(sign * (bend[0] - (sign === 1 ? right : left)) >= 18);
        assert.ok(sign * (tip[0] - bend[0]) > 20);
      }
    });
  }
}
