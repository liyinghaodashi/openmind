import {markdownWordCount} from './word-count.js';
import {stylesheetText} from '../ui/colors.js';
import {tokenRanges,alertLineRanges,textBlocks} from './code-highlights.js';
import {createMermaidPreview} from './mermaid-preview.js';

function dataUrl(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function embedImage(image){
  const src=image.getAttribute('src');
  if(!src||src.startsWith('data:'))return;
  const url=new URL(src,document.baseURI);
  if(url.protocol!=='blob:'&&url.origin!==location.origin)return;
  const response=await fetch(url);
  if(!response.ok)throw Error('文档图片读取失败，无法导出。');
  const blob=await response.blob();
  if(!blob.type.startsWith('image/'))throw Error('文档图片格式无效，无法导出。');
  image.src=await dataUrl(blob);
}

async function renderCode(block){
  const language=block.querySelector('[data-type="code-block-info"]')?.textContent.replaceAll('\u200b','').trim().toLowerCase();
  const code=block.querySelector('pre code');
  if(!code)return;
  if(language==='mermaid'||language==='map'){
    const renderer=await import('../vendor/pele/pele.js');
    const preview=createMermaidPreview(renderer,code.textContent.replaceAll('\u200b',''),{exportInline:true});
    if(!preview.blob){
      block.dataset.mermaidPreview='error';
      return;
    }
    block.replaceChildren();
    block.dataset.mermaidPreview='ready';
    block.setAttribute('role','img');
    block.setAttribute('aria-label','Mermaid 图表');
    block.style.setProperty('--mermaid-image','url("'+await dataUrl(preview.blob)+'")');
    block.style.setProperty('--mermaid-height',Math.min(360,preview.height+24)+'px');
    return;
  }
  const grammar=Object.hasOwn(Prism.languages,language)&&Prism.languages[language];
  if(!grammar||typeof grammar!=='object')return;
  wrapHighlights(tokenRanges(code,grammar,language));
}

function wrapHighlights(ranges){
  for(const [style,range] of ranges.reverse()){
    const span=range.startContainer.ownerDocument.createElement('span');
    span.className='md-'+style;
    range.surroundContents(span);
  }
}

function makeReadOnly(root){
  root.querySelectorAll('script,style,link,meta,base,iframe,object,embed,button,textarea,select,input:not([type=checkbox]),template').forEach(node=>node.remove());
  for(const node of root.querySelectorAll('*')){
    for(const name of node.getAttributeNames()){
      if(/^on/i.test(name)||['contenteditable','autofocus','srcset','data-code-caret','draggable'].includes(name))node.removeAttribute(name);
    }
    node.classList.remove('vditor-ir__node--expand');
    if(node.matches('input')){
      node.defaultChecked=node.checked;
      node.disabled=true;
    }
    if(node.matches('a')&&!/^(https?:|mailto:|#)/i.test(node.getAttribute('href')))node.removeAttribute('href');
  }
  for(const label of root.querySelectorAll('.vditor-ir__link')){
    const href=label.parentElement.querySelector('.vditor-ir__marker--link')?.textContent;
    if(!/^(https?:|mailto:|#)/i.test(href))continue;
    const link=document.createElement('a');
    link.href=href;
    label.replaceWith(link);
    link.append(label);
  }
}

export async function createMarkdownHtml(markdown,title,showWordCount=true){
  const doc=document.implementation.createHTMLDocument();
  doc.documentElement.lang='zh-CN';
  doc.head.innerHTML=`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https: http:; base-uri 'none'; form-action 'none'">`;
  doc.title=title;
  const style=doc.createElement('style');
  style.textContent=['/src/vendor/vditor/dist/index.css','/styles/colors.css','/styles/app.css','/styles/markdown.css']
    .map(path=>stylesheetText(path)).join('\n').replace(/::highlight\((md-\w+)\)/g,'.$1')+`
    a.outline-row{text-decoration:none}a.level-1{color:inherit}#sidebar .section-label{height:26px;flex:none}
    #document-outline a:hover{background:var(--color-gray-238)}
    #markdown-editor .vditor-reset{overflow:auto;-webkit-user-modify:read-only}
    #markdown-editor [data-mermaid-preview]>[data-type="code-block-info"]{cursor:default}
    #markdown-editor [data-mermaid-preview="ready"]{padding-bottom:0}
    @media(max-width:720px){.sidebar{max-width:32vw;padding-inline:8px}#markdown-editor .vditor-reset{padding:24px 16px 80px!important}}`;
  doc.head.append(style);
  doc.body.className='markdown-mode';
  doc.body.innerHTML=`<aside id="sidebar" class="sidebar">
    <div class="section-label"><span id="sidebar-title">大纲</span></div>
    <nav id="document-outline" class="file-tree" aria-label="文档大纲"></nav></aside>
    <main class="main" id="workspace-page"><header class="toolbar"><h1 id="document-title"></h1></header>
    <div class="workbench"><section id="markdown-page" class="markdown-page">
    <div id="markdown-editor" class="vditor"><div class="vditor-content"><div class="vditor-ir" style="display:block">
    <pre class="vditor-reset"></pre></div></div></div></section></div></main>`;
  doc.getElementById('document-title').textContent=title;
  for(const property of ['--sidebar-width','--sidebar-font-size']){
    doc.getElementById('sidebar').style.setProperty(property,document.getElementById('sidebar').style.getPropertyValue(property));
  }
  const root=doc.querySelector('.vditor-reset');
  if(showWordCount){
    const counter=doc.createElement('span');
    counter.className='markdown-word-count';
    counter.textContent=markdownWordCount(markdown.editable);
    doc.getElementById('markdown-page').append(counter);
  }
  const copy=markdown.editable.cloneNode(true);
  while(copy.firstChild)root.append(copy.firstChild);
  makeReadOnly(root);
  for(const block of root.querySelectorAll(textBlocks))wrapHighlights(alertLineRanges(block));
  root.querySelectorAll('[data-type="img"]>.vditor-ir__marker').forEach(marker=>marker.remove());
  const nav=doc.getElementById('document-outline');
  const headings=markdown.headings();
  root.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((element,index)=>{
    const {id,level,label}=headings[index];
    element.id=id;
    const link=doc.createElement('a');
    link.className='outline-row level-'+level;
    link.href='#'+id;
    link.textContent=label||'空标题';
    nav.append(link);
  });
  for(const link of root.querySelectorAll('a[href^="#"]')){
    let target;
    try{target=decodeURIComponent(link.getAttribute('href').slice(1))}catch{continue}
    const heading=headings.find(({element,label})=>element.id===target||element.id.startsWith('ir-'+target+'_')||label===target);
    if(heading)link.href='#'+heading.id;
  }
  if(!nav.childElementCount)nav.innerHTML='<p class="tree-placeholder">当前文档没有标题。</p>';
  await Promise.all([...root.querySelectorAll('img')].map(embedImage));
  for(const block of root.querySelectorAll('[data-type="code-block"]'))await renderCode(block);
  return '<!doctype html>\n'+doc.documentElement.outerHTML;
}
