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

test('并排分区跨区直连时保持两列坐标，受阻或需要标签时保留绕行', () => {
  const graph = 'flowchart TD\nsubgraph S[service - hr]\nA[biz]\nB[api]\nend\n' +
    'subgraph T[server - raw]\nC[biz]\nD[api]\nend\nU[ui - hr] --> A\nV[ui - raw] --> C\n';
  const flowchart = {curve:'linear', openMindSections:[['S','TB'],['T','TB']], rankSpacing:64, nodeSpacing:36};
  const draw = (edge, source = graph) => render(source + edge, {config:{flowchart}}).svg;
  const coords = svg => svg.match(/data-id="[ABCDUV]" transform="translate\([^)]+\)"/g);
  const before = coords(draw(''));
  assert.equal(before.length, 6);
  for (const [from, to] of [['A','D'], ['D','A']]) {
    const svg = draw(from + ' --> ' + to);
    assert.deepEqual(coords(svg), before);
    assert.match(svg, new RegExp('data-id="L_' + from + '_' + to + '_0"><path d="M[0-9.,]+L[0-9.,]+"'));
  }
  const labeled = draw('A -->|调用| D');
  assert.match(labeled, /调用/);
  assert.match(labeled, /data-id="L_A_D_0"><path d="M[0-9.,]+L[0-9.,]+L/);
  const blocked = draw('A --> F', graph.replace('D[api]', 'D[很宽很宽很宽很宽很宽的中间节点]\nF'));
  assert.match(blocked, /data-id="L_A_F_0"><path d="M[0-9.,]+L[0-9.,]+L/);
});
