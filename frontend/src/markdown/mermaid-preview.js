import {treeRows} from './tree-source.js';
import {blankEventIds,eventLayout} from './event-model.js';
import {stylesheetText} from '../ui/colors.js';
import {flowchartPositions} from './flowchart-position.js';
import {recoverSwimlaneOrder} from './swimlane-order.js';
const theme = '--pele-surface:var(--color-diagram-surface);--pele-surface-alt:var(--color-diagram-alt);--pele-border:var(--color-diagram-border);--pele-line:var(--color-diagram-line);--pele-fg:var(--color-diagram-text);--pele-radius:9px;';

function ensureSwimlaneLength(root, direction) {
  const lanes = [...root.querySelectorAll('.pele-cluster')];
  if (!lanes.length || !lanes.every(lane => lane.matches('.pele-lane'))) return;

  const horizontal = direction==='LR' || direction==='RL';
  const dimension = horizontal?'width':'height';
  const index = horizontal?2:3;
  const outlines = lanes.map(lane => lane.querySelector('rect'));
  const extraLength = Math.max(0, 560 - Number(outlines[0].getAttribute(dimension)));
  if (!extraLength) return;
  for (const outline of outlines) {
    outline.setAttribute(dimension, Number(outline.getAttribute(dimension)) + extraLength);
  }
  const viewBox = root.getAttribute('viewBox').split(/\s+/).map(Number);
  viewBox[index] += extraLength;
  root.setAttribute('viewBox', viewBox.join(' '));
  root.setAttribute(dimension, viewBox[index]);
}

function maskFlowchartEdges(root) {
  const edges = root.querySelector('.pele-edges');
  const backgrounds = root.querySelectorAll('.pele-edge-label > rect');
  const outlines = root.querySelectorAll('.pele-cluster-title > [fill="none"][stroke]');
  if (!edges || (!backgrounds.length && !outlines.length)) return;

  const mask = root.ownerDocument.createElementNS(root.namespaceURI, 'mask');
  mask.id = 'flowchart-label-gaps';
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  const canvas = root.ownerDocument.createElementNS(root.namespaceURI, 'rect');
  canvas.setAttribute('width', '100%');
  canvas.setAttribute('height', '100%');
  canvas.setAttribute('fill', 'white');
  mask.append(canvas);
  for (const rect of backgrounds) {
    rect.setAttribute('fill', 'black');
    mask.append(rect);
  }
  for (const outline of outlines) {
    outline.setAttribute('fill', 'black');
    outline.setAttribute('stroke', 'black');
    mask.append(outline);
  }
  root.prepend(mask);
  if (outlines.length) root.querySelector('.pele-casings')?.setAttribute('mask', 'url(#flowchart-label-gaps)');
  edges.setAttribute('mask', 'url(#flowchart-label-gaps)');
}

function cropInlineBlock(root){
  const host=document.createElement('div');
  host.style.cssText='position:fixed;visibility:hidden;pointer-events:none;inset:0;overflow:hidden';
  host.setAttribute('aria-hidden','true');
  host.attachShadow({mode:'closed'}).append(root);
  document.body.append(host);
  try{
    const box=root.getBBox();
    if(!box.width||!box.height)return;
    const view=root.viewBox.baseVal;
    const padding=8;
    const x=Math.max(view.x,Math.floor(box.x-padding));
    const y=Math.max(view.y,Math.floor(box.y-padding));
    const right=Math.min(view.x+view.width,Math.ceil(box.x+box.width+padding));
    const bottom=Math.min(view.y+view.height,Math.ceil(box.y+box.height+padding));
    const width=right-x,height=bottom-y;
    if(width<=0||height<=0||(width===view.width&&height===view.height))return;
    root.setAttribute('viewBox',[x,y,width,height].join(' '));
    root.setAttribute('width',width);
    root.setAttribute('height',height);
    return new XMLSerializer().serializeToString(root);
  }finally{host.remove()}
}

function inlineSize(root){
  const {width,height}=root.viewBox.baseVal;
  let smallest=parseFloat(root.style.fontSize)||16;
  for(const element of root.querySelectorAll('[font-size]')){
    const size=parseFloat(element.getAttribute('font-size'));
    if(size>0)smallest=Math.min(smallest,size);
  }
  return {widthEm:width/smallest,ratio:width/height};
}

export function setInlineDiagram(block,url,{widthEm,ratio}){
  block.style.setProperty('--mermaid-image','url("'+url+'")');
  block.style.setProperty('--mermaid-width',widthEm+'em');
  block.style.setProperty('--mermaid-ratio',String(ratio));
}

export function createMermaidPreview({render, parse, detectType}, source, {dragPreview=false,exportInline=false}={}) {
  try {
    const layoutSource=recoverSwimlaneOrder(source);
    const options={links:false, images:false, fontFamily:'system-ui, sans-serif'};
    let model,positions;
    const type=detectType(layoutSource);
    const eventModel=type==='eventmodeling'?eventLayout(source,parse):undefined;
    if(type==='flowchart'){
      model=parse(source);
      positions=flowchartPositions(source,model);
      const horizontal=model.direction==='LR'||model.direction==='RL';
      options.config={flowchart:{curve:'linear',openMindAfter:[...positions.after],openMindSections:[...positions.arrangements],rankSpacing:horizontal?68:64,nodeSpacing:horizontal?30:36}};
    }
    const {svg} = render(eventModel??layoutSource, options);
    const root=new DOMParser().parseFromString(svg,'image/svg+xml').documentElement;
    let diagram = svg;
    let geometry,cards,cardViewBox,cropped,tree;
    if(type==='treeView'){
      const viewBox=root.getAttribute('viewBox');
      const [, ,width,height]=viewBox.split(/\s+/).map(Number);
      const rows=treeRows(source,parse(source));
      const labels=[...root.querySelectorAll('.pele-node > text.pele-label')];
      const step=labels.length>1?Number(labels[1].getAttribute('y'))-Number(labels[0].getAttribute('y')):28;
      const boxes=labels.map((label,index)=>({
        x:4,y:height-8-(labels.length-index)*step+1,width:width-8,height:step-2,rx:5
      }));
      tree={viewBox,boxes,rows:rows?.length===boxes.length?rows:null};
      if(tree.rows?.some(row=>row.color)){
        for(const {index,color} of tree.rows){
          if(!color)continue;
          for(const text of labels[index].parentElement.querySelectorAll('.pele-label,.pele-tree-description')){
            text.setAttribute('fill',color);
            text.style.fill='color-mix(in srgb, '+color+' 70%, black)';
          }
        }
        diagram=new XMLSerializer().serializeToString(root);
      }
    }
    if(svg.includes('class="pele pele-eventmodeling"')){
      if(eventModel){
        const bounds=root.getAttribute('viewBox').split(/\s+/).map(Number);
        const extra=Math.max(0,560-bounds[2]);
        for(const lane of root.querySelectorAll('.pele-em-lane > rect')){
          lane.setAttribute('width',Number(lane.getAttribute('width'))+extra);
        }
        bounds[2]+=extra;
        root.setAttribute('width',bounds[2]);
        root.setAttribute('viewBox',bounds.join(' '));
      }
      cardViewBox=root.getAttribute('viewBox');
      const boxes=new Map((eventModel??parse(source)).boxes.map(box=>[box.id,box]));
      const blanks=blankEventIds(source);
      cards=[];
      for(const node of root.querySelectorAll('.pele-node[data-id]')){
        const box=boxes.get(node.getAttribute('data-id'));
        const rect=node.querySelector('rect');
        if(!box||!rect)continue;
        if(blanks.has(box.id)){
          node.querySelector('.pele-label')?.remove();
          box.entity='';
        }
        const attributes={rx:9};
        for(const key of ['x','y','width','height'])attributes[key]=rect.getAttribute(key);
        cards.push({box,attributes});
      }
      if(eventModel||blanks.size)diagram=new XMLSerializer().serializeToString(root);
    }
    const swimlane=svg.includes('class="pele pele-swimlane"');
    const block=svg.includes('class="pele pele-block"');
    if (block || swimlane || svg.includes('class="pele pele-flowchart"')) {
      model??=parse(source);
      if(swimlane)ensureSwimlaneLength(root,model.direction);
      const headers = [...root.querySelectorAll('.pele-cluster.pele-lane')].map(lane => {
        const header = lane.querySelector('rect:nth-of-type(2)');
        const id = lane.getAttribute('data-id');
        return {kind:'lane', tag:'rect', id, label:lane.textContent.trim() || id, x:header.getAttribute('x'), y:header.getAttribute('y'),
          width:header.getAttribute('width'), height:header.getAttribute('height')};
      });
      const parents=new Map(),groups=[];
      if(block){
        for(const group of [model.root,...model.byId.values()]){
          if(group.type==='composite')for(const child of group.children)parents.set(child.id,group);
        }
        for(const cluster of root.querySelectorAll('.pele-cluster[data-id]')){
          const id=cluster.getAttribute('data-id'),rect=cluster.querySelector('rect');
          if(!rect||!parents.has(id))continue;
          const attributes={rx:9};
          for(const key of ['x','y','width','height'])attributes[key]=rect.getAttribute(key);
          const group=model.byId.get(id);
          const cells=group.children.reduce((sum,child)=>sum+(child.widthInColumns||1),0);
          const orientation=group.vertical?'vertical':group.columns>0&&cells>group.columns?null:'horizontal';
          groups.push({kind:'group',tag:'rect',id,label:group.label||'分组',parent:parents.get(id),attributes,
            orientation,childCount:group.children.filter(child=>child.type!=='space').length});
        }
      }
      if(type==='flowchart'){
        for(const cluster of root.querySelectorAll('.pele-cluster[data-id]')){
          const id=cluster.getAttribute('data-id'),rect=cluster.querySelector('rect');
          const section=model.subgraphLookup.get(id);
          if(!rect||!section)continue;
          const attributes={rx:9};
          for(const key of ['x','y','width','height'])attributes[key]=rect.getAttribute(key);
          const styles=model.nodes.get(id)?.styles??[];
          const color=key=>styles.findLast(style=>style.startsWith(key+':'))?.slice(key.length+1).trim().toLowerCase()??'';
          groups.push({kind:'group',tag:'rect',id,stroke:color('stroke'),fill:color('fill'),
            label:cluster.querySelector('.pele-cluster-label')?.textContent||section.title,attributes});
        }
      }
      const nodes = [];
      const borderColors=new Map();
      for (const node of root.querySelectorAll('.pele-node[data-id]')) {
        const shape = node.querySelector('rect, ellipse, circle, polygon, path');
        if (!shape) continue;
        const attributes = {transform:node.getAttribute('transform')};
        for (const key of ['x','y','width','height','rx','ry','r','cx','cy','points','d']) {
          if (shape.hasAttribute(key)) attributes[key] = shape.getAttribute(key);
        }
        if (shape.localName==='rect' && !attributes.rx) attributes.rx=9;
        const id=node.getAttribute('data-id');
        const lines=[...node.querySelectorAll('.pele-label > tspan[y]')];
        const label=lines.length?lines.map(line=>line.textContent===' '?'':line.textContent).join('\n'):node.textContent.trim();
        const definition=(block?model.byId:model.nodes).get(id);
        if(type==='flowchart'&&shape.style.stroke)borderColors.set(id,shape.style.stroke);
        const stroke=type==='flowchart'?definition?.styles?.findLast(style=>/^stroke\s*:/i.test(style))?.split(':')[1].trim().toLowerCase()??'':'';
        nodes.push({kind:'node',stroke,parent:parents.get(id), tag:shape.localName, id, shape:definition?.type, span:definition?.widthInColumns, label:label || id, attributes, targets:new Map()});
      }
      if(!block){
        const byId = new Map(nodes.map(node => [node.id, node]));
        const labels=new Map([...root.querySelectorAll('.pele-edge-label[data-id]')].map(el=>{
          const lines=[...el.querySelectorAll('text > tspan[y]')];
          const label=lines.length?lines.map(line=>line.textContent===' '?'':line.textContent).join('\n'):el.textContent.trim();
          return [el.getAttribute('data-id'),label];
        }));
        for (const edge of model.edges) {
          const start = byId.get(edge.start), target = byId.get(edge.end);
          if (!start || !target || edge.stroke==='invisible') continue;
          const key=swimlane?target:edge.id;
          const row=start.targets.get(key);
          if(row)row.edgeIds.push(edge.id);
          else start.targets.set(key,{target,id:edge.id,type:edge.type,edgeIds:[edge.id],start:edge.start,end:edge.end,label:labels.get(edge.id)||''});
        }
      }
      geometry = {positions,type:block?'block':swimlane?'swimlane':'flowchart', direction:model.direction, viewBox:root.getAttribute('viewBox'), headers, nodes, groups};
      if(block&&!dragPreview&&model.root.children.some(node=>node.type==='space')){
        cropped=cropInlineBlock(root);
      }
      if(type==='flowchart'){
        if(borderColors.size){
          const starts=new Map(model.edges.map(edge=>[edge.id,edge.start]));
          for(const edge of root.querySelectorAll('.pele-edge[data-id]')){
            const color=borderColors.get(starts.get(edge.getAttribute('data-id')));
            if(!color||color==='none')continue;
            edge.style.stroke=color;
            for(const marker of edge.querySelectorAll('.pele-marker[fill]:not([fill="none"])'))marker.style.fill=color;
          }
        }
        maskFlowchartEdges(root);
        diagram = new XMLSerializer().serializeToString(root);
      }
      if(swimlane){
        const style=root.ownerDocument.createElementNS(root.namespaceURI,'style');
        style.textContent=`
          .pele-swimlane>g{--_a:var(--color-lane-accent);--_b:var(--color-lane-border);--_s:var(--color-lane-surface);--_fg:var(--color-lane-text);--_m:var(--color-lane-muted);--_l:var(--color-lane-line)}
          .pele-swimlane .pele-lane>rect:first-child[fill="none"]{fill:var(--color-surface)}
          .pele-swimlane .pele-label{fill:var(--_fg)}
          .pele-swimlane .pele-cluster-label{font-weight:600}
        `;
        root.append(style);
        diagram = new XMLSerializer().serializeToString(root);
      }
    }
    const palette = stylesheetText('/styles/colors.css');
    function imageBlob(markup){
      const themed = markup.replace('style="', 'style="' + theme)
        .replace(/<svg\b[^>]*>/, tag => tag + '<style>' + palette + '</style>');
      return new Blob([themed], {type:'image/svg+xml'});
    }
    if(exportInline)return {blob:imageBlob(cropped??diagram),size:inlineSize(root)};
    const blob=imageBlob(diagram);
    if(dragPreview)return {geometry,blob};
    const url=URL.createObjectURL(blob);
    const inlineUrl=cropped&&URL.createObjectURL(imageBlob(cropped));
    function deletionPreview(edgeIds){
      const edges=edgeIds.map(id=>'.pele-edge[data-id="'+CSS.escape(id)+'"]').join(',');
      const selector=':is('+edges+')';
      const css=selector+' > :not([stroke="none"]){stroke:var(--color-danger)!important}'+
        selector+' > .pele-marker[fill]:not([fill="none"]){fill:var(--color-danger)!important}';
      const style='<style><![CDATA['+css+']]></style></svg>';
      return URL.createObjectURL(new Blob([blob.slice(0,-'</svg>'.length),style],{type:blob.type}));
    }
    return {source, url, inlineUrl, tree, cards, cardViewBox, deletionPreview, size:inlineSize(root), geometry};
  } catch (error) {
    return {source, error:error.message || '请检查 Mermaid 语法'};
  }
}
