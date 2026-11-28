const theme = '--pele-surface:rgba(255,255,255,.78);--pele-surface-alt:#e0ecee;--pele-border:#94aaaF;--pele-line:#516975;--pele-fg:#213540;--pele-radius:9px;';

function ensureSwimlaneWidth(root) {
  const lanes = [...root.querySelectorAll('.pele-cluster')];
  if (!lanes.length || !lanes.every(lane => lane.matches('.pele-lane') && lane.querySelector('g[transform^="rotate(-90"]'))) return;

  const outlines = lanes.map(lane => lane.querySelector('rect'));
  const extraWidth = Math.max(0, 560 - Number(outlines[0].getAttribute('width')));
  if (!extraWidth) return;
  for (const outline of outlines) {
    outline.setAttribute('width', Number(outline.getAttribute('width')) + extraWidth);
  }
  const viewBox = root.getAttribute('viewBox').split(/\s+/).map(Number);
  viewBox[2] += extraWidth;
  root.setAttribute('viewBox', viewBox.join(' '));
  root.setAttribute('width', viewBox[2]);
}

export function createMermaidPreview({render, parse}, source) {
  try {
    const {svg, height} = render(source, {links:false, images:false, fontFamily:'system-ui, sans-serif'});
    let diagram = svg;
    let geometry;
    if (svg.includes('class="pele pele-swimlane"')) {
      const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
      ensureSwimlaneWidth(root);
      const headers = [...root.querySelectorAll('.pele-cluster.pele-lane')].map(lane => {
        const header = lane.querySelector('rect:nth-of-type(2)');
        const id = lane.getAttribute('data-id');
        return {kind:'lane', tag:'rect', id, label:lane.textContent.trim() || id, x:header.getAttribute('x'), y:header.getAttribute('y'),
          width:header.getAttribute('width'), height:header.getAttribute('height')};
      });
      const nodes = [];
      for (const node of root.querySelectorAll('.pele-node[data-id]')) {
        const shape = node.querySelector('rect, ellipse, circle, polygon, path');
        if (!shape) continue;
        const attributes = {transform:node.getAttribute('transform')};
        for (const key of ['x','y','width','height','rx','ry','r','cx','cy','points','d']) {
          if (shape.hasAttribute(key)) attributes[key] = shape.getAttribute(key);
        }
        if (shape.localName==='rect' && !attributes.rx) attributes.rx=9;
        const id=node.getAttribute('data-id');
        nodes.push({kind:'node', tag:shape.localName, id, label:node.textContent.trim() || id, attributes, targets:new Set()});
      }
      const byId = new Map(nodes.map(node => [node.id, node]));
      for (const edge of parse(source).edges) {
        const start = byId.get(edge.start), target = byId.get(edge.end);
        if (start && target && edge.stroke !== 'invisible') start.targets.add(target);
      }
      geometry = {viewBox:root.getAttribute('viewBox'), headers, nodes};
      diagram = new XMLSerializer().serializeToString(root);
    }
    const themed = diagram.replace('style="', 'style="' + theme);
    const url = URL.createObjectURL(new Blob([themed], {type:'image/svg+xml'}));
    return {source, url, height, geometry};
  } catch (error) {
    return {source, error:error.message || '请检查 Mermaid 语法'};
  }
}
