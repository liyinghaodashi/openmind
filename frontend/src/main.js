import {bindSnapshotMenu} from './ui/snapshot-menu.js';
import {bindMarkdownZoom} from './markdown/font-zoom.js';
import {markdownWordCount} from './markdown/word-count.js';
import {bindFavoriteFiles,createFavoriteFiles} from './workspace/favorite-files.js';
import {colorValue} from './ui/colors.js';
import {createMindHtml} from './mind/export-html.js';
import {createSplitView,workspacePath} from './workspace/split-view.js';
import {createFileTree} from './workspace/file-tree.js';
import {bindSourceLines} from './ui/source-lines.js';
import {preferenceFields} from './ui/preferences.js';
import {createWorkspaceMenu} from './workspace/menu.js';
import {createDocumentCommands} from './document/commands.js';
import {createOutline} from './outline/controller.js';
import {createMindSelection} from './mind/selection.js';
import {nodePath,nodeAtPath} from './mind/tree-navigation.js';
import {EditQueue} from './document/queue.js';
import {MindMap} from './mind/mindmap.js';
import {createSidebarCollapse} from './workspace/sidebar-collapse.js';
import {bindSidebarResize} from './workspace/sidebar-resize.js';
import {mountSettings} from './ui/settings.js';
import {bindToolbarMaximise} from './ui/toolbar-maximise.js';
import {mountFileActions} from './workspace/file-actions.js';
import {sourceSelection,restoreBodySelection,restoreSourceSelection} from './markdown/source-selection.js';
import {createMarkdownHtml} from './markdown/export-html.js';
import {MarkdownEditor} from './markdown/markdown-editor.js';
import {isMindMapPath,documentTitle,documentAssetBase,markdownLinkTarget,newDocumentName} from './document/document-mode.js';
import {mountDocumentKind} from './ui/document-kind.js';
import {mountGlobalCaret} from './ui/global-caret.js';
import {mountDocumentSearch} from './document/document-search.js';
import {bindExternalDrop} from './workspace/external-drop.js';
import {mountFileTreeDrag,movedTreePath} from './workspace/file-tree-drag.js';
import {bindCodeViewer} from './markdown/code-viewer.js';
import {TableActions} from './markdown/table-actions.js';
import {mountFileTreeHover} from './workspace/file-tree-hover.js';
import {MindHistory} from './mind/mind-history.js';

mountGlobalCaret();

const $=id=>document.getElementById(id);
const fileTreeHover=mountFileTreeHover($('file-tree'));
const paneHost=window.frameElement?.attachPane?window.frameElement:null;
const native=(paneHost?parent:window).go?.desktop?.App;
const preview=!native;
const favoriteFiles=createFavoriteFiles(()=>window.localStorage,()=>refreshFavoriteFiles(),
  ()=>toast('收藏无法写入本机，仅在本次会话中有效。'));
let sourceViewEnabled=true;
const sourceLines=bindSourceLines($('source-editor'),$('source-lines'));
let mindZoomControlsEnabled=true;
let alwaysOnTop=false;
let compactWindow=false;
let mdCompactWindowEnabled=false;
let mdWordCountEnabled=true;
let switchingCompactWindow=false;
let compactSourceOpen=false;
let mainCanvasView=null;
let mainWindowAlwaysOnTop=false;
function updatePinButton(){
  $('toggle-always-on-top').setAttribute('aria-pressed',String(alwaysOnTop));
  const label=alwaysOnTop?'取消置顶':'始终置顶';
  $('toggle-always-on-top').title=label+'（⌥⌘T）';
  $('toggle-always-on-top').setAttribute('aria-label',label);
}
$('toggle-always-on-top').disabled=preview;
$('toggle-always-on-top').onclick=()=>{
  if(switchingCompactWindow)return;
  try{
    window.runtime.WindowSetAlwaysOnTop(!alwaysOnTop);
    alwaysOnTop=!alwaysOnTop;
    updatePinButton();
  }catch(error){toast(errorText(error))}
};
document.addEventListener('keydown',event=>{
  if(event.isComposing||event.keyCode===229||!event.metaKey||!event.altKey||event.ctrlKey||event.shiftKey||event.code!=='KeyT'||$('toggle-always-on-top').disabled)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if(!event.repeat)$('toggle-always-on-top').click();
},true);
document.querySelector('.toolbar-actions').addEventListener('keydown',event=>{
  if(event.isComposing||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||!['ArrowLeft','ArrowRight'].includes(event.key))return;
  const buttons=[...event.currentTarget.querySelectorAll('button:not(:disabled)')].filter(button=>button.getClientRects().length);
  const index=buttons.indexOf(event.target.closest('button'));
  if(index<0)return;
  event.preventDefault();
  buttons[(index+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length].focus();
});
bindToolbarMaximise(document.querySelector('.toolbar'),native?()=>{if(!compactWindow&&!switchingCompactWindow)void native.ToggleWindowMaximise().catch(error=>toast(errorText(error)))}:undefined);
const state={workspace:null,snapshot:null,expanded:new Set(['']),selectedDir:'',queue:null,blocked:false,sourceOpen:false,editor:null,composing:false,lastInput:null,checking:false,closing:false,draft:null};
const mindHistory=new MindHistory();
const call=async(name,...args)=>{
  if(!native)throw new Error('这是只读界面预览，请启动 macOS 应用使用文件读写。');
  return native[name](...args);
};
function focusDocument(){
  const element=state.sourceOpen?$('source-editor'):state.snapshot&&!isMindMapPath(state.snapshot.path)?markdown.editable:$('canvas');
  element?.focus({preventScroll:true});
}
const sharedView={
  busy(session){
    return !!session&&state.snapshot?.session===session&&
      !!(state.composing||state.queue.pending||finishing||addingChild||deletingNode||movingNode||state.nodeDragging||markdown.imageTask);
  },
  receive(previous,snapshot,restoreFolds){
    if(state.snapshot?.session!==previous||state.snapshot.path!==snapshot.path||state.blocked)return;
    if(state.composing||state.queue.pending){
      state.blocked=true;setEditorsReadOnly();
      banner('两栏同时产生了修改，请保留本栏草稿后重新读取。',true);
      return;
    }
    if(state.editor){
      state.editor.remove();state.editor=null;map.editor=null;map.editing=null;
    }
    if(map.selected){
      const selected=nodePath(state.snapshot.root,map.selected);
      map.selected=snapshot.nodeIdMap?snapshot.nodeIdMap[map.selected]||null:nodeAtPath(snapshot.root,selected)?.id||null;
    }
    const scroll=markdown.scrollElement.scrollTop;
    mindHistory.clear();state.draft=null;
    applySnapshot(snapshot,{fromPeer:true,restoreFolds});
    resetSourceInput();markdown.scrollElement.scrollTop=scroll;
  }
};
function peerView(){return paneHost?paneHost.sharedView:split.sharedView}
function peerEditing(){return peerView()?.busy(state.snapshot?.session)}
const split=createSplitView({
  sharedView,container:$('workspace-page'),divider:$('split-divider'),closeSession:()=>native?.CloseRightDocument(),
  closeRequested:()=>split.withSaved(split.close).then(focusDocument).catch(error=>toast(errorText(error))),
  focusOther:fullPath=>{if(!fullPath||workspacePath(state.workspace?.root,state.snapshot?.path)!==fullPath)return false;focusDocument();return true},
  toggleSettings:()=>toggleSettings(),handleSidebarShortcut
});
if(paneHost){
  $('close-right').hidden=false;
  $('close-right').onclick=()=>paneHost.closeRequested();
  $('toggle-always-on-top').disabled=true;
}
for(const type of ['beforeinput','paste','drop','compositionstart','keydown','click','dblclick']){
  document.addEventListener(type,event=>{
    if(!event.target.closest?.('.workbench,.node-context-menu')||!peerEditing())return;
    event.preventDefault();event.stopImmediatePropagation();toast('另一栏正在保存，请稍后编辑。');
  },true);
}
const commands=createDocumentCommands({write:edit=>call('ApplyEdit',edit),getSnapshot:()=>state.snapshot,captureHistory:captureMindHistory,history:mindHistory});
$('enter-compact-window').onclick=()=>void setCompactWindow(true);
$('return-main-window').onclick=()=>void setCompactWindow(false);

async function setCompactWindow(enabled){
  if(paneHost||split.path||compactWindow===enabled||switchingCompactWindow||state.navigating||state.closing||state.checking||document.querySelector('dialog[open]'))return false;
  const mind=state.snapshot&&isMindMapPath(state.snapshot.path);
  if(enabled&&(!state.snapshot||(!mind&&!mdCompactWindowEnabled)||document.body.classList.contains('settings-open')))return false;
  switchingCompactWindow=true;state.navigating=true;
  try{
    if((enabled||!state.blocked)&&!await readyToNavigate())return false;
    const previousView=enabled&&mind?{x:map.x,y:map.y,scale:map.scale}:null;
    await call('SetCompactWindow',enabled,!!mind);
    if(enabled){
      mainWindowAlwaysOnTop=alwaysOnTop;alwaysOnTop=true;
      compactSourceOpen=state.sourceOpen;
      if(state.sourceOpen&&!mind)markdown.load(state.snapshot.source,{session:state.snapshot.session,path:state.snapshot.path});
      state.sourceOpen=false;
      fileActions.closeMenu();closeWorkspaceMenu();documentSearch.close(false);
    }else{
      alwaysOnTop=mainWindowAlwaysOnTop;
      state.sourceOpen=compactSourceOpen&&sourceViewEnabled&&!state.blocked;
    }
    compactWindow=enabled;
    syncMarkdownZoom();
    document.body.classList.toggle('compact-window',enabled);
    updateDocumentView();
    if(mind){
      if(enabled){mainCanvasView=previousView;map.fit()}
      else if(mainCanvasView){Object.assign(map,mainCanvasView);mainCanvasView=null;map.schedule()}
      map.canvas.focus({preventScroll:true});
    }
    updatePinButton();
    return true;
  }catch(error){toast(errorText(error));return false}
  finally{
    switchingCompactWindow=false;state.navigating=false;updateDocumentView();
    $('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
  }
}
let toastTimer;
function toast(message){$('toast').textContent=String(message);$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4200)}
function errorText(error){return error?.message||String(error)}
const fileActions=mountFileActions({
  isFavorite:path=>favoriteFiles.has(workspacePath(state.workspace?.root,path)),
  toggleFavorite:path=>favoriteFiles.toggle(workspacePath(state.workspace?.root,path)),
  menu:$('file-context-menu'),renameDialog:$('rename-file-dialog'),deleteDialog:$('delete-file-dialog'),
  openRight:async path=>{
    if(state.navigating||state.closing||compactWindow)return;
    if(split.path&&workspacePath(state.workspace?.root,path)===split.fullPath){split.focus();return}
    state.navigating=true;
    const opening=!split.path;
    try {
      if(path===state.snapshot?.path){
        await externalCheck;
        if(!await readyToNavigate())return;
      }
      await split.open(path);
      if(opening&&state.snapshot&&isMindMapPath(state.snapshot.path))map.reveal(map.selected||map.layout?.positions[0]?.id);
    }
    finally { state.navigating=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor }
  },
  create:(directory,parent)=>beginCreate(directory,parent),
  begin:async(entry,action)=>{
    if(preview){toast('请在 macOS 应用中重命名或删除文件。');return false}
    if(state.navigating||state.checking||state.closing)return false;
    if(action==='rename'&&entry.path===state.snapshot?.path&&!isMindMapPath(entry.path)&&!state.sourceOpen&&!markdown.imageTask){
      if(!canNavigate())return false;
      state.renamingMarkdown=true;
      state.navigating=true;
      return true;
    }
    state.navigating=true;
    try{if(await readyToNavigate()){setEditorsReadOnly();return true}}
    catch(error){toast(errorText(error))}
    state.navigating=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
    return false;
  },
  finish:()=>{state.renamingMarkdown=false;state.navigating=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor},
  rename:(entry,name)=>split.withSaved(async()=>{
    if(state.renamingMarkdown&&!await readyToNavigate())throw new Error('请先完成正文保存，再重命名。');
    const result=await call('RenameDocument',entry.path,name);
    favoriteFiles.relocate(state.workspace.root,entry.path,result.path);
    const closed=state.snapshot?.path===entry.path&&!result.snapshot;
    if(entry.directory){
      state.expanded=new Set([...state.expanded].map(path=>movedTreePath(path,entry.path,result.path)));
      state.selectedDir=movedTreePath(state.selectedDir,entry.path,result.path);
      fileTree.invalidate();
    }
    if(result.snapshot){
      const sourceOpen=state.sourceOpen,modeChanged=isMindMapPath(state.snapshot.path)!==isMindMapPath(result.snapshot.path);
      if(modeChanged){map.clear();map.selected=null}
      applySnapshot(result.snapshot,{resetView:modeChanged,renamed:state.renamingMarkdown});state.sourceOpen=sourceOpen;updateDocumentView();resetSourceInput();
    }else if(closed)clearCurrentDocument();
    await refreshTree();renderTree();
    await split.relocated(state.workspace.root,entry.path,result.path);
  }),
  remove:entry=>split.withSaved(async()=>{
    await call('DeleteDocument',entry.path);
    favoriteFiles.relocate(state.workspace.root,entry.path,null);
    const within=path=>path===entry.path||entry.directory&&path.startsWith(entry.path+'/');
    if(state.snapshot&&within(state.snapshot.path))clearCurrentDocument();
    if(entry.directory){
      state.expanded=new Set([...state.expanded].filter(path=>!within(path)));
      if(within(state.selectedDir))state.selectedDir=entry.path.includes('/')?entry.path.slice(0,entry.path.lastIndexOf('/')):'';
      fileTree.invalidate();
    }
    await refreshTree();renderTree();
    await split.relocated(state.workspace.root,entry.path,null);
  }),
  onError:error=>toast(errorText(error))
});
fileActions.bindBackground($('file-tree'));
document.addEventListener('keydown',event=>{
  if(event.key!=='F6'||!event.shiftKey||event.metaKey||event.ctrlKey||event.altKey||event.isComposing||event.keyCode===229)return;
  event.preventDefault();event.stopImmediatePropagation();
  if(event.repeat||preview||!state.snapshot||state.navigating||state.checking||state.closing||state.composing||switchingSettings||switchingCompactWindow||fileActions.active||document.querySelector('dialog[open]')||document.body.classList.contains('settings-open'))return;
  if(paneHost)return;
  const path=state.snapshot.path;
  closeWorkspaceMenu();documentSearch.close(false);
  void fileActions.renameEntry({path,name:path.split('/').pop(),directory:false});
},true);
const fileTreeDrag=mountFileTreeDrag({
  tree:$('file-tree'),rootTarget:$('sidebar-title').parentElement,rootLabel:$('sidebar-title'),
  canDrag:()=>!!state.workspace&&!preview&&!state.navigating&&!state.checking&&!state.closing&&!state.blocked&&!state.composing&&!state.fileMoving&&!state.nodeDragging&&!addingChild&&!deletingNode&&!movingNode&&!fileActions.active&&!document.querySelector('dialog[open]')&&!document.body.classList.contains('settings-open'),
  beforeDrag:()=>{fileActions.closeMenu();closeWorkspaceMenu();if(state.snapshot&&!isMindMapPath(state.snapshot.path)&&!state.sourceOpen)markdown.flush()},
  move:relocateEntry,
  dragOut:path=>call('DragFile',path),
  onState:active=>{
    state.fileDragging=active;
    if(active){fileTree.cancelRefresh();setEditorsReadOnly()}
    else {
      if(state.editor)state.editor.readOnly=state.blocked||state.closing;
      updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
      queueMicrotask(()=>{if(!state.navigating)void refreshTree()});
    }
  },
  onError:error=>toast(errorText(error))
});
const fileTree=createFileTree({
  tree:$('file-tree'),searchInput:$('file-search'),searchButton:$('toggle-file-search'),state,preview,fileActions,fileTreeHover,fileTreeDrag,openDocument,
  listDirectory:path=>call('ListDirectory',path),
  report:error=>banner('工作区暂时不可用：'+errorText(error))
});
const {refresh:refreshTree,render:renderTree}=fileTree;

async function relocateEntry(entry,parent){
  if(state.navigating||state.closing)return;
  state.navigating=true;state.fileMoving=true;
  try{
    if(!await readyToNavigate())return;
    const result=await split.withSaved(async()=>{
      const moved=await call('MoveEntry',entry.path,parent);
      favoriteFiles.relocate(state.workspace.root,entry.path,moved.path);
      await split.relocated(state.workspace.root,entry.path,moved.path);
      return moved;
    });
    state.expanded=new Set([...state.expanded].map(path=>movedTreePath(path,entry.path,result.path)));
    state.selectedDir=movedTreePath(state.selectedDir,entry.path,result.path);
    if(result.snapshot){
      const sourceOpen=state.sourceOpen,scroll=markdown.scrollElement.scrollTop;
      state.selectedDir=result.snapshot.path.includes('/')?result.snapshot.path.slice(0,result.snapshot.path.lastIndexOf('/')):'';
      applySnapshot(result.snapshot);state.sourceOpen=sourceOpen;updateDocumentView();resetSourceInput();
      markdown.scrollElement.scrollTop=scroll;
    }
    fileTree.invalidate();
  }catch(error){toast(errorText(error))}
  finally{
    try{await refreshTree({afterMove:true});renderTree()}
    finally{state.fileMoving=false;state.navigating=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor}
  }
}
function clearCurrentDocument(){
  mindHistory.clear();
  state.snapshot=null;state.queue.reset();state.draft=null;state.sourceOpen=false;map.clear();map.selected=null;markdown.clear();
  $('source-editor').value='';resetSourceInput();$('source-size').textContent='0 字节';
  refreshFavoriteFiles();
  $('document-title').textContent='选择一份 Markdown';$('welcome').hidden=false;$('error-banner').hidden=true;
  updateDocumentView();renderOutline();
}
function banner(message,reload=false){$('error-text').textContent=message;$('error-banner').hidden=false;$('reload-document').hidden=!reload}
async function exportMermaidPng(url){
  if(preview){toast('请在 macOS 应用中导出 PNG。');return}
  const filename=documentTitle(state.snapshot.path)+'.png';
  try{
    const image=new Image();
    image.src=url;
    await image.decode();
    const width=image.naturalWidth,height=image.naturalHeight;
    const scale=Math.min(2,16384/Math.max(width,height),Math.sqrt(16777216/(width*height)));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.floor(width*scale));
    canvas.height=Math.max(1,Math.floor(height*scale));
    const context=canvas.getContext('2d');
    context.fillStyle=colorValue('--color-surface');
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    await call('SavePNG',filename,canvas.toDataURL('image/png'));
  }catch(error){toast(errorText(error))}
}
async function exportMindMapPng(){
  if(preview){toast('请在 macOS 应用中导出 PNG。');return}
  if(!state.snapshot||!isMindMapPath(state.snapshot.path))return;
  if(!await finishNode())return;
  try{
    const data=await map.createPng();
    await call('SavePNG',documentTitle(state.snapshot.path)+'.png',data);
    toast('已导出 PNG。');
  }catch(error){toast(errorText(error))}
}
let exportingMarkdown=false;
const snapshotMenu=bindSnapshotMenu($('publish-snapshot'),$('snapshot-list'),{
  call,runtime:(paneHost?parent:window).runtime,toast,errorText,
  async publish(){
    if(exportingMarkdown||state.composing||state.navigating||state.closing)return;
    if(preview){toast('请在 macOS 应用中发布快照。');return}
    if(markdown.imageTask){toast('图片处理中，请稍后再发布。');return}
    const {workspaceRoot,path,session}=state.snapshot;
    const mind=isMindMapPath(path);
    if(mind&&(!await finishNode()||state.snapshot?.session!==session))return;
    const title=documentTitle(path);
    const html=mind?createMindHtml(map,title):await createMarkdownHtml(markdown,title,mdWordCountEnabled);
    if(state.snapshot?.session!==session||state.closing)return;
    return call('PublishSnapshot',workspacePath(workspaceRoot,path),html);
  }
});
const exportButton=$('export-document');
let mindExportFormat='html';
function useMindPng(){
  return map.exportPngEnabled&&mindExportFormat==='png';
}
exportButton.onclick=async()=>{
  if(!state.snapshot||exportingMarkdown||state.composing||state.navigating||state.closing)return;
  if(isMindMapPath(state.snapshot.path)){
    return useMindPng()?exportMindMapPng():exportMindMapHtml();
  }
  if(preview){toast('请在 macOS 应用中导出 HTML。');return}
  if(markdown.imageTask){toast('图片处理中，请稍后再导出。');return}
  exportingMarkdown=true;
  syncMarkdownView();
  try{
    const title=documentTitle(state.snapshot.path);
    const html=await createMarkdownHtml(markdown,title,mdWordCountEnabled);
    if(await call('SaveHTML',title+'.html',html))toast('已导出 HTML。');
  }catch(error){toast(errorText(error))}
  finally{exportingMarkdown=false;syncMarkdownView()}
};
async function exportMindMapHtml(){
  if(preview){toast('请在 macOS 应用中导出 HTML。');return}
  if(!state.snapshot||!isMindMapPath(state.snapshot.path)||!await finishNode())return;
  try{
    const title=documentTitle(state.snapshot.path);
    if(await call('SaveHTML',title+'.html',createMindHtml(map,title)))toast('已导出 HTML。');
  }catch(error){toast(errorText(error))}
}
const map=new MindMap({canvas:$('canvas'),scene:$('scene'),nodes:$('nodes'),edges:$('edges'),onEdit:editNode,onSelect:selectNode,onCreateMain:()=>addNode({main:true}),onFocus:toggleFocusMode,onFold:toggleNodeFold,onFoldKid:id=>toggleNodeFold(id,'node-fold-kid'),onFoldGrandchildren:id=>toggleNodeFold(id,'node-fold-grandchildren'),onColor:setNodeColor,onCopyTree:id=>copyNode(id,{tree:true}),onExport:exportMindMapPng,onExportHtml:exportMindMapHtml,onLayout:updateOutlineCollapseButtons,onZoom:scale=>$('zoom-value').textContent=Math.round(scale*100)+'%',canDrag:canDragNode,onMove:relocateNode,onDragState:active=>{state.nodeDragging=active;if(state.editor)state.editor.readOnly=active||state.blocked||state.closing;$('source-editor').readOnly=active||preview||state.blocked||state.closing||!!state.editor}});
let mdImageStorageMode='base64';
function updateMarkdownWordCount(){
  const counter=$('markdown-word-count');
  counter.hidden=!mdWordCountEnabled||!markdown.loaded;
  if(!counter.hidden)counter.textContent=markdownWordCount(markdown.editable);
}
const markdown=new MarkdownEditor({container:$('markdown-editor'),onInput:text=>enqueue('source',text),onComposition:composing=>state.composing=composing,onBeforeInput:canInputMarkdown,onOutline:()=>{if(state.snapshot&&!isMindMapPath(state.snapshot.path)){renderOutline();updateMarkdownWordCount()}},images:{importImage:(session,data)=>call('ImportImage',session,data),convertImage:(session,data)=>call('ConvertImageAVIF',session,data),discardImages:(session,paths)=>call('DiscardImages',session,paths),getImageStorageMode:()=>mdImageStorageMode,onError:error=>toast(errorText(error))}});
const documentSearch=mountDocumentSearch({
  bar:$('document-search'),input:$('document-search-input'),count:$('document-search-count'),
  previous:$('document-search-previous'),next:$('document-search-next'),closeButton:$('document-search-close'),
  canOpen:()=>!!state.snapshot&&!compactWindow&&!switchingCompactWindow&&!state.closing&&!document.body.classList.contains('settings-open')&&!document.querySelector('dialog[open]'),
  beforeOpen:async()=>{
    if(state.fileDragging||state.composing||state.navigating||state.nodeDragging||addingChild||deletingNode||movingNode)return false;
    return state.editor?finishNode():true;
  },
  getTarget:()=>{
    if(!state.snapshot)return null;
    const mode=state.sourceOpen?'source':isMindMapPath(state.snapshot.path)?'mindmap':'markdown';
    const key=state.snapshot.session+':'+state.snapshot.path+':'+mode+':'+(mode==='mindmap'?map.focusedId||'':'');
    if(mode==='source')return {key,type:'textarea',element:$('source-editor')};
    if(mode==='markdown')return {key,type:'markdown',element:markdown.editable};
    const range=match=>{
      const text=match&&map.elements.get(match.id)?.querySelector('.node-label')?.firstChild;
      if(!text||match.end>text.length)return null;
      const found=document.createRange();found.setStart(text,match.start);found.setEnd(text,match.end);return found;
    };
    return {key,type:'mindmap',element:$('canvas'),root:map.viewRoot,range,reveal:async match=>{
      if(state.navigating||state.nodeDragging||state.composing||addingChild||deletingNode||movingNode)return null;
      const path=nodePath(state.snapshot.root,match.id);if(!path)return null;
      for(let depth=0;depth<path.length;depth++)map.collapsed.delete(nodeAtPath(state.snapshot.root,path.slice(0,depth)).id);
      map.selected=match.id;map.setRoot(state.snapshot.root);
      const position=map.layout.positions.find(position=>position.id===match.id);if(!position)return null;
      map.x=map.canvas.clientWidth/2-(position.x+position.width/2)*map.scale;
      map.y=map.canvas.clientHeight/2-(position.y+position.height/2)*map.scale;map.render();return range(match);
    }};
  },
  onError:error=>toast(errorText(error))
});
function canInputMarkdown(source,event){
  if(state.blocked||state.closing||state.navigating||state.fileDragging||!state.snapshot)return false;
  if(!state.composing&&!state.queue.canAccept(new TextEncoder().encode(source).length+new TextEncoder().encode(event.data||'').length+1024)){toast('文件正在写入，请稍候再输入。');return false}
  return true;
}
function updateDocumentView(){
  const opened=!!state.snapshot,mind=opened&&isMindMapPath(state.snapshot.path);
  const compactAvailable=opened&&(mind||mdCompactWindowEnabled);
  $('enter-compact-window').hidden=!compactAvailable||compactWindow;
  $('enter-compact-window').disabled=!compactAvailable||preview||state.navigating||state.closing;
  $('return-main-window').hidden=!compactWindow;
  $('return-main-window').disabled=state.navigating||state.closing;
  document.body.classList.toggle('markdown-mode',opened&&!mind);
  document.body.classList.toggle('source-open',opened&&state.sourceOpen);
  $('canvas').hidden=opened&&!mind;
  const showMarkdown=opened&&!mind&&!state.sourceOpen;
  $('markdown-page').hidden=!showMarkdown;
  if(!showMarkdown)markdown.codeViewer?.dismiss();
  $('source-panel').hidden=!opened||!state.sourceOpen;
  $('zoom-controls').hidden=!mind||!mindZoomControlsEnabled;
  syncMarkdownView();
  markdown.setReadOnly(preview||!opened||mind||state.blocked||state.closing||(state.navigating&&!state.renamingMarkdown)||state.fileDragging||state.sourceOpen);
  if(!opened)documentSearch.close(false);
}

function syncMarkdownView(){
  const button=$('toggle-source'),viewer=markdown.codeViewer;
  const opened=!!state.snapshot,isMarkdown=opened&&!isMindMapPath(state.snapshot.path);
  syncFavoriteViewer(!!viewer?.isOpen);
  exportButton.hidden=!opened||state.sourceOpen||compactWindow||!!viewer?.isOpen;
  exportButton.disabled=exportingMarkdown;
  exportButton.title=opened&&!isMarkdown&&useMindPng()?'导出为 PNG':'导出为 HTML';
  exportButton.setAttribute('aria-label',exportButton.title);
  snapshotMenu.setVisible(!state.sourceOpen&&!compactWindow&&!viewer?.isOpen&&(opened||snapshotMenu.active),opened);
  markdown.setHighlightsVisible?.(isMarkdown&&!state.sourceOpen&&!viewer?.isOpen);
  const sourceOpen=viewer?.isOpen?viewer.sourceOpen:opened&&state.sourceOpen;
  button.hidden=!sourceViewEnabled;
  button.disabled=!opened||!sourceViewEnabled;
  button.setAttribute('aria-pressed',String(sourceOpen));
  if(viewer?.isOpen){
    $('source-toggle-label').textContent=sourceOpen?'图表':'原文';
    button.title=sourceOpen?'返回 Mermaid 图表（⌘/）':'显示 Mermaid 原文（⌘/）';
    button.setAttribute('aria-controls','markdown-mermaid-source');
  }else{
    $('source-toggle-label').textContent=isMarkdown&&sourceOpen?'正文':'原文';
    button.title=isMarkdown?(sourceOpen?'返回正文编辑（⌘/）':'切换到 Markdown 原文（⌘/）'):'显示 Markdown 原文';
    button.setAttribute('aria-controls','source-panel');
  }
  if(isMarkdown)button.setAttribute('aria-keyshortcuts','Meta+/');
  else button.removeAttribute('aria-keyshortcuts');
}

function applySnapshot(snapshot,{resetView=false,external=false,restoreFolds=false,fromPeer=false,renamed=false}={}){
  const previous=state.snapshot;
  if(snapshot.imageWarning)toast(snapshot.imageWarning);
  const pathChanged=previous?.path!==snapshot.path||previous?.workspaceRoot!==snapshot.workspaceRoot;
  if(resetView||pathChanged||external)mindHistory.clear();
  if(isMindMapPath(snapshot.path)&&(resetView||pathChanged||external||restoreFolds)){
    map.collapsed.clear();
    const restore=node=>{if(node.isFoldKid)map.collapsed.add(node.id);node.children.forEach(restore)};
    restore(snapshot.root);
  }
  state.snapshot=snapshot;
  if(pathChanged)state.sourceOpen=false;
  $('welcome').hidden=true;
  updateDocumentView();
  $('document-title').textContent=documentTitle(snapshot.path);
  if(pathChanged)refreshFavoriteFiles();
  const source=$('source-editor');
  if(!state.composing&&(!state.queue?.pending||external)){const start=source.selectionStart,end=source.selectionEnd,scroll=source.scrollTop;source.value=snapshot.source;source.setSelectionRange(Math.min(start,source.value.length),Math.min(end,source.value.length));source.scrollTop=scroll;sourceLines.refresh()}
  source.readOnly=preview||state.blocked||state.closing||state.navigating||state.fileDragging||addingChild||deletingNode||movingNode||!!state.editor;
  $('source-size').textContent=new TextEncoder().encode(snapshot.source).length.toLocaleString()+' 字节';
  if(isMindMapPath(snapshot.path)){
    const focusedId=snapshot.focusedId||null;
    map.setRoot(snapshot.root,{resetView,focusedId});
    if(resetView&&focusedId)map.focusBranch(focusedId);
  }
  else if(renamed&&!resetView&&markdown.loaded&&markdown.session===snapshot.session&&markdown.source===snapshot.source
    &&documentAssetBase(markdown.session,markdown.path)===documentAssetBase(snapshot.session,snapshot.path)){
    markdown.path=snapshot.path;
  }
  else if(resetView||pathChanged||external||fromPeer||state.sourceOpen&&!state.queue.pending&&!state.composing){markdown.load(snapshot.source,{session:snapshot.session,path:snapshot.path,reset:resetView||pathChanged})}
  renderOutline();if(pathChanged)renderTree();
  documentSearch.refresh({reset:pathChanged,jump:external});
  if(previous&&!fromPeer&&!resetView&&!pathChanged)peerView()?.receive(previous.session,snapshot,restoreFolds||external);
}

state.queue=new EditQueue({
  write:commands.apply,
  onCommit:(reply,edit)=>{
    if(edit.kind==='node-fold-kid'){
      if(edit.text==='true')map.collapsed.add(edit.nodeId);else map.collapsed.delete(edit.nodeId);
    }
    if(edit.kind==='node-fold-grandchildren'){
      const node=nodeAtPath(reply.root,nodePath(reply.root,edit.nodeId));
      map.collapsed.delete(node.id);
      for(const child of node.children)if(child.children.length)map.collapsed.add(child.id);
    }
    applySnapshot(reply,{restoreFolds:edit.kind==='source'});
  },
  onError:async error=>{state.blocked=true;setEditorsReadOnly();let message=errorText(error);try{const path=await preserveDraft();message+='。本地内容已保留到恢复副本。';state.recoveryPath=path}catch(e){message+='；恢复副本失败：'+errorText(e)+'。请保留窗口并复制文字。'}banner(message,true)}
});

function setEditorsReadOnly(){if(state.editor)state.editor.readOnly=true;$('source-editor').readOnly=true;markdown.setReadOnly(true)}
function enqueue(kind,text,nodeId=''){
  if(preview||!state.snapshot||state.blocked)return;
  state.draft={kind,nodeId,text};
  try{state.queue.push(commands.prepare({kind,text,nodeId}))}
  catch(error){state.blocked=true;setEditorsReadOnly();banner(errorText(error),true);void preserveDraft().catch(e=>banner(errorText(error)+' 恢复副本失败：'+errorText(e),true));}
}
async function preserveDraft(){
  if(!state.snapshot)return '';
  let draft=state.draft;
  if(state.editor)draft={kind:'label',nodeId:map.editing,text:state.editor.value};
  else if(!isMindMapPath(state.snapshot.path))draft={kind:'source',nodeId:'',text:state.sourceOpen?$('source-editor').value:markdown.currentSource()};
  if(!draft)draft={kind:'source',nodeId:'',text:state.snapshot.source};
  return call('PreserveDraft',state.snapshot.session,draft.kind,draft.nodeId,draft.text);
}
function bindInput(element,kind,nodeId=''){
  let composing=false,last=element.value;
  const commit=()=>{if(element.value===last)return;last=element.value;enqueue(kind,element.value,nodeId)};
  element.addEventListener('compositionstart',()=>{composing=true;state.composing=true});
  element.addEventListener('compositionend',()=>{composing=false;state.composing=false;commit()});
  element.addEventListener('input',event=>{if(!composing&&!event.isComposing)commit()});
  element.addEventListener('beforeinput',event=>{if(state.blocked||state.closing||(!composing&&!state.queue.canAccept(new TextEncoder().encode(element.value).length+1024))){event.preventDefault();toast('文件正在写入，请稍候再输入。')}});
  return ()=>{last=element.value};
}
const resetSourceInput=bindInput($('source-editor'),'source');

let editRequest=0;
let addingChild=false;
let deletingNode=false;
let movingNode=false;
const moveSelection=createMindSelection({state,map,preview,
  operations:{get busy(){return addingChild||deletingNode||movingNode},begin(){movingNode=true;++editRequest},end(){movingNode=false}},
  finishNode,sourceEditor:$('source-editor'),onError:error=>banner(errorText(error))
});
function captureMindHistory(){
  const root=state.snapshot.root;
  return {source:state.snapshot.source,selected:nodePath(root,map.selected),collapsed:[...map.collapsed].map(id=>nodePath(root,id)).filter(Boolean)};
}
async function restoreMindHistory(direction){
  if(preview||state.fileDragging||state.nodeDragging||addingChild||deletingNode||movingNode||state.checking||state.blocked||state.closing||state.composing||state.navigating||!state.snapshot||!isMindMapPath(state.snapshot.path))return;
  movingNode=true;++editRequest;setEditorsReadOnly();
  try{
    if(!await finishNode()||!await state.queue.drain())return;
    const target=mindHistory.target(direction);if(!target)return;
    const current=captureMindHistory();
    const snapshot=await commands.apply(commands.prepare({kind:'restore-mind',text:target.source}));
    mindHistory.commit(direction,current);
    applySnapshot(snapshot);resetSourceInput();state.draft=null;
    map.selected=nodeAtPath(snapshot.root,target.selected)?.id||null;
    map.collapsed=new Set(target.collapsed.map(path=>nodeAtPath(snapshot.root,path)?.id).filter(Boolean));
    map.setRoot(snapshot.root);map.reveal(map.selected);map.render();renderOutline();documentSearch.refresh({reset:true,preserveView:true});
    (map.elements.get(map.selected)||map.canvas).focus({preventScroll:true});
  }catch(error){banner(errorText(error),true)}finally{
    movingNode=false;
    if(state.editor)state.editor.readOnly=state.blocked||state.closing;
    $('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
  }
}
document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.isComposing||state.composing||event.keyCode===229||!event.metaKey||event.ctrlKey||event.altKey||event.key.toLowerCase()!=='z'||!state.snapshot||!isMindMapPath(state.snapshot.path)||document.body.classList.contains('settings-open')||document.querySelector('dialog[open]')||event.target.closest('input,textarea,[contenteditable="true"]'))return;
  event.preventDefault();event.stopImmediatePropagation();
  if(!event.repeat)void restoreMindHistory(event.shiftKey?'redo':'undo');
},true);
async function toggleFocusMode(id,{fromOutline=false}={}){
  if(state.fileDragging||state.nodeDragging||addingChild||deletingNode||movingNode||state.checking||state.blocked||state.closing||state.composing||state.navigating||!state.snapshot)return;
  const path=nodePath(state.snapshot.root,id);if(!path)return;
  movingNode=true;++editRequest;setEditorsReadOnly();
  try{
    if(!await finishNode()||!await state.queue.drain())return;
    const node=nodeAtPath(state.snapshot.root,path);if(!node)return;
    if(fromOutline&&map.focusedId!==node.id){
      for(let depth=0;depth<path.length;depth++)map.collapsed.delete(nodeAtPath(state.snapshot.root,path.slice(0,depth))?.id);
      map.setRoot(state.snapshot.root);
    }
    if(preview){
      map.toggleFocus(node.id);
    }else{
      enqueue('node-focus',String(map.focusedId!==node.id),node.id);
      if(!await state.queue.drain())return;
      state.draft=null;map.selected=node.id;resetSourceInput();
    }
    if(fromOutline&&map.focusedId)map.focusBranch(node.id);
    map.render();renderOutline();documentSearch.refresh({reset:true,preserveView:true});
    map.elements.get(node.id)?.focus({preventScroll:true});
  }catch(error){banner(errorText(error))}finally{
    movingNode=false;
    if(state.editor)state.editor.readOnly=state.blocked||state.closing;
    $('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
  }
}
function canDragNode(){
  return !!state.snapshot&&isMindMapPath(state.snapshot.path)&&!state.fileDragging&&!addingChild&&!deletingNode&&!movingNode&&!state.checking&&!state.blocked&&!state.closing&&!state.composing&&!state.navigating&&!state.queue.pending&&!finishing&&!document.querySelector('dialog[open]')&&!document.body.classList.contains('settings-open');
}
async function toggleNodeFold(id,kind='node-fold'){
  if(state.fileDragging||state.nodeDragging||addingChild||deletingNode||movingNode||state.checking||state.blocked||state.closing||state.composing||state.navigating||!state.snapshot||!isMindMapPath(state.snapshot.path))return;
  if(preview){toast('请在 macOS 应用中折叠节点。');return}
  const path=nodePath(state.snapshot.root,id);if(!path)return;
  movingNode=true;++editRequest;setEditorsReadOnly();
  try{
    if(!await finishNode()||!await state.queue.drain())return;
    const node=nodeAtPath(state.snapshot.root,path);if(!node)return;
    if(kind!=='node-fold'&&!node.children.length)return;
    const folded=kind==='node-fold-kid'?map.collapsed.has(node.id):node.isFold;
    enqueue(kind,kind==='node-fold-grandchildren'?'':String(!folded),node.id);
    if(!await state.queue.drain())return;
    state.draft=null;map.selected=node.id;map.setRoot(state.snapshot.root);map.render();map.elements.get(node.id)?.focus({preventScroll:true});
  }catch(error){banner(errorText(error),true)}finally{
    movingNode=false;
    if(state.editor)state.editor.readOnly=state.blocked||state.closing;
    $('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
  }
}
async function setNodeColor(id,color){
  if(state.fileDragging||state.nodeDragging||addingChild||deletingNode||movingNode||state.checking||state.blocked||state.closing||state.composing||state.navigating||!state.snapshot||!isMindMapPath(state.snapshot.path))return;
  if(preview){toast('请在 macOS 应用中设置节点颜色。');return}
  const path=nodePath(state.snapshot.root,id);if(!path)return;
  movingNode=true;++editRequest;setEditorsReadOnly();
  try{
    if(!await finishNode()||!await state.queue.drain())return;
    const node=nodeAtPath(state.snapshot.root,path);if(!node)return;
    enqueue('node-color',color,node.id);
    if(!await state.queue.drain())return;
    state.draft=null;map.selected=node.id;map.render();map.elements.get(node.id)?.focus({preventScroll:true});
  }catch(error){banner(errorText(error),true)}finally{
    movingNode=false;
    if(state.editor)state.editor.readOnly=state.blocked||state.closing;
    $('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
  }
}
async function relocateNode(id,targetID,placement){
  if(!canDragNode())return;
  if(preview){toast('请在 macOS 应用中拖动节点。');return}
  const sourcePath=nodePath(state.snapshot.root,id),targetPath=nodePath(state.snapshot.root,targetID);
  if(!sourcePath?.length||!targetPath)return;
  const folded=[...map.collapsed].map(id=>nodePath(state.snapshot.root,id)).filter(Boolean);
  movingNode=true;++editRequest;setEditorsReadOnly();
  try{
    if(!await finishNode()||!await state.queue.drain())return;
    const node=nodeAtPath(state.snapshot.root,sourcePath),target=nodeAtPath(state.snapshot.root,targetPath);
    if(!node||!target)return;
    const collapsed=folded.map(path=>nodeAtPath(state.snapshot.root,path)?.id).filter(Boolean);
    const snapshot=await commands.apply(commands.prepare({kind:'move-node',nodeId:node.id,targetId:target.id,placement,text:''}));
    map.collapsed=new Set(collapsed.map(id=>snapshot.nodeIdMap?.[id]).filter(Boolean));
    map.selected=snapshot.focusNodeId;
    const movedPath=nodePath(snapshot.root,map.selected);
    for(let i=0;i<(movedPath?.length||0);i++)map.collapsed.delete(nodeAtPath(snapshot.root,movedPath.slice(0,i)).id);
    applySnapshot(snapshot);resetSourceInput();state.draft=null;map.reveal(map.selected);map.render();map.elements.get(map.selected)?.focus({preventScroll:true});
  }catch(error){banner(errorText(error),true)}finally{
    movingNode=false;
    if(state.editor)state.editor.readOnly=state.blocked||state.closing;
    $('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
  }
}

function copyNodeText(event){
  if(!state.snapshot||!isMindMapPath(state.snapshot.path)||!map.selected||state.composing||event.isComposing)return;
  if(state.editor&&event.target===state.editor&&state.editor.selectionStart!==state.editor.selectionEnd)return;
  if(window.getSelection()?.isCollapsed===false)return;
  event.preventDefault();
  if(event.repeat)return;
  copyNode(map.selected);
}
function copyNode(id,{tree=false}={}){
  if(!state.snapshot||!isMindMapPath(state.snapshot.path)||!id||state.composing||state.navigating||state.closing||state.nodeDragging||state.fileDragging||addingChild||deletingNode||movingNode||finishing||tree&&!map.copyTreeEnabled)return;
  const label=state.editor&&map.editing===id?state.editor.value:null;
  void call(tree?'CopyNodeMarkdown':'CopyNodeText',state.snapshot.session,id,label).catch(error=>toast(errorText(error)));
}
$('canvas').addEventListener('copy',copyNodeText);
$('canvas').addEventListener('keydown',event=>{
  if(event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='c')copyNodeText(event);
});
$('canvas').addEventListener('keydown',event=>{
  if(state.editor)return;
  if(event.ctrlKey||event.altKey||event.shiftKey||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)||!map.selected)return;
  if(event.isComposing||state.composing||event.keyCode===229)return;
  event.preventDefault();
  void moveSelection(event.key);
});
function addChild(sibling=false){return addNode({sibling})}
async function addNode({sibling=false,main=false}={}){
  if(state.fileDragging||state.nodeDragging||addingChild||deletingNode||movingNode||state.checking||state.blocked||state.closing||state.composing||state.navigating||!state.snapshot||!isMindMapPath(state.snapshot.path)||(!main&&!map.selected))return;
  if(preview){toast('请在 macOS 应用中新增节点。');return}
  const path=main?[]:nodePath(state.snapshot.root,map.selected);
  if(!path)return;
  if(sibling&&!path.length){toast('根节点不能新增同级节点。');return}
  if(sibling&&map.selected===map.focusedId){toast('聚焦节点不能新增同级节点。');return}
  addingChild=true;++editRequest;
  if(state.editor)state.editor.readOnly=true;
  $('source-editor').readOnly=true;
  try{
    if(!await finishNode()||!await state.queue.drain())return;
    const parent=nodeAtPath(state.snapshot.root,path);
    if(!parent)return;
    const folded=[...map.collapsed].map(id=>nodePath(state.snapshot.root,id)).filter(Boolean);
    const snapshot=await commands.apply(commands.prepare({kind:sibling?'insert-sibling':'insert-child',nodeId:parent.id,text:''}));
    map.collapsed=new Set(folded.map(foldedPath=>{
      const nextPath=[...foldedPath];
      if(sibling&&nextPath.length>=path.length&&path.slice(0,-1).every((value,index)=>nextPath[index]===value)&&nextPath[path.length-1]>path[path.length-1])nextPath[path.length-1]++;
      return nodeAtPath(snapshot.root,nextPath)?.id;
    }).filter(Boolean));
    map.collapsed.delete(nodeAtPath(snapshot.root,sibling?path.slice(0,-1):path)?.id);
    map.selected=snapshot.createdNodeId;
    applySnapshot(snapshot);resetSourceInput();map.reveal(snapshot.createdNodeId);
    addingChild=false;
    await editNode(snapshot.createdNodeId);
  }catch(error){banner(errorText(error),true)}finally{
    addingChild=false;
    if(state.editor)state.editor.readOnly=state.blocked||state.closing;
    $('source-editor').readOnly=preview||state.blocked||!!state.editor;
  }
}
$('canvas').addEventListener('keydown',event=>{if(event.key==='Tab'&&!event.shiftKey&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&map.selected){if(event.isComposing||state.composing||event.keyCode===229)return;event.preventDefault();if(!event.repeat)void addChild()}});
$('canvas').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&map.selected){if(event.isComposing||state.composing||event.keyCode===229)return;event.preventDefault();if(!event.repeat){if(state.editor||finishing)void finishNodeSelection();else void editNode(map.selected)}}});
$('delete-node-dialog').addEventListener('keydown',event=>{
  if(event.isComposing||event.metaKey||event.ctrlKey||event.altKey)return;
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
  event.preventDefault();
  const buttons=[...$('delete-node-dialog').querySelectorAll('.dialog-actions button')];
  const index=buttons.indexOf(document.activeElement);
  buttons[(index+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length].focus();
});
async function deleteNode(){
  if(state.fileDragging||state.nodeDragging||addingChild||deletingNode||movingNode||state.checking||state.blocked||state.closing||state.composing||state.navigating||!state.snapshot||!map.selected)return;
  if(preview){toast('请在 macOS 应用中删除节点。');return}
  const path=nodePath(state.snapshot.root,map.selected);
  if(!path?.length){toast('根节点不能删除。');return}
  deletingNode=true;++editRequest;
  let restoreID=null;
  if(state.editor)state.editor.readOnly=true;
  $('source-editor').readOnly=true;
  try{
    if(!await finishNode()||!await state.queue.drain())return;
    const target=nodeAtPath(state.snapshot.root,path);if(!target)return;
    restoreID=target.id;
    if(target.children.length){
      const count=node=>node.children.reduce((sum,child)=>sum+1+count(child),0);
      const dialog=$('delete-node-dialog');
      $('delete-node-description').textContent=`将删除“${target.label}”及其 ${count(target)} 个后代节点，对应的 Markdown 内容也会删除。`;
      dialog.returnValue='cancel';
      const confirmed=new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='delete'),{once:true}));
      dialog.showModal();dialog.querySelector('button[value="cancel"]').focus();if(!await confirmed)return;
    }
    const snapshot=await commands.apply(commands.prepare({kind:'delete-node',nodeId:target.id,text:''}));
    map.collapsed=new Set([...map.collapsed].map(id=>snapshot.nodeIdMap?.[id]).filter(Boolean));
    map.selected=snapshot.focusNodeId;restoreID=null;
    applySnapshot(snapshot);resetSourceInput();map.reveal(map.selected);map.render();
    map.elements.get(map.selected)?.focus();
  }catch(error){banner(errorText(error),true)}finally{
    deletingNode=false;
    if(state.editor)state.editor.readOnly=state.blocked||state.closing;
    $('source-editor').readOnly=preview||state.blocked||!!state.editor;
    if(restoreID&&!state.blocked&&!state.closing)await editNode(restoreID);
  }
}
$('canvas').addEventListener('keydown',event=>{
  const del=event.key==='Delete'&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.shiftKey;
  const commandBackspace=event.key==='Backspace'&&event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.shiftKey;
  if((del||commandBackspace)&&map.selected){event.preventDefault();if(!event.repeat&&!event.isComposing)void deleteNode()}
});
async function selectNode(id){
  if(state.fileDragging||state.nodeDragging||addingChild||deletingNode||movingNode||state.checking||state.navigating||state.blocked||state.closing||state.composing||!state.snapshot)return;
  const path=id===null?null:nodePath(state.snapshot.root,id);
  if(id!==null&&!path)return;
  const request=++editRequest;
  if((state.editor||finishing)&&(!await finishNode()||request!==editRequest))return;
  map.selected=id===null?null:nodeAtPath(state.snapshot.root,path)?.id;
  map.setRoot(state.snapshot.root);map.render();
  (map.elements.get(map.selected)||map.canvas).focus({preventScroll:true});
}
async function finishNodeSelection(){
  const request=++editRequest;
  if(!await finishNode()||request!==editRequest)return;
  map.render();map.elements.get(map.selected)?.focus({preventScroll:true});
}
async function editNode(id){
  if(preview){toast('只读界面预览；在 macOS 应用中可以直接编辑。');return}
  if(state.fileDragging||state.nodeDragging||addingChild||deletingNode||movingNode||state.navigating||state.blocked||state.closing||!state.snapshot)return;
  const request=++editRequest;
  if(state.editor&&map.editing===id)return;
  const path=nodePath(state.snapshot.root,id);if(!path)return;
  if(!await finishNode()||request!==editRequest)return;
  if(!await state.queue.drain()||request!==editRequest||state.blocked||state.closing)return;
  id=nodeAtPath(state.snapshot.root,path)?.id;
  const p=map.layout.positions.find(p=>p.id===id);
  if(!p||!p.node.editable){toast('该节点包含复杂结构，请在 Markdown 原文中编辑。');return}
  const editor=map.createEditor(p);
  state.editor=editor;map.editor=editor;map.editing=id;map.selected=id;state.draft=null;$('source-editor').readOnly=true;
  map.nodes.append(editor);bindInput(editor,'label',id);editor.addEventListener('input',()=>map.setRoot(map.root));
  let contextSelection=null;
  editor.addEventListener('pointerdown',event=>{
    contextSelection=event.button===2||event.ctrlKey&&event.button===0?[editor.selectionStart,editor.selectionEnd,editor.selectionDirection]:null;
    if(contextSelection)event.preventDefault();
  });
  editor.addEventListener('contextmenu',()=>{if(contextSelection){editor.setSelectionRange(...contextSelection);contextSelection=null}});
  editor.addEventListener('mousedown',event=>{if(event.button===2||event.ctrlKey&&event.button===0||event.detail>1)event.preventDefault()});
  editor.addEventListener('keydown',event=>{if(event.isComposing||state.composing||event.keyCode===229)return;if(event.key==='Escape'){event.preventDefault();if(!map.nodeMenu.hidden){map.closeNodeMenu(true);return}void finishNodeSelection()}});
  editor.addEventListener('blur',()=>{setTimeout(()=>{if(!state.nodeDragging&&!state.closing&&state.editor===editor)void finishNode()},0)});
  map.setRoot(map.root);map.render();editor.focus();editor.setSelectionRange(editor.value.length,editor.value.length);
}
let finishing=null;
async function finishNode(){
  if(finishing)return finishing;if(!state.editor)return !state.blocked;
  finishing=(async()=>{
    if(state.composing)return false;
    const editor=state.editor;
    editor.readOnly=true;
    if(!await state.queue.drain()||state.blocked){editor.readOnly=state.blocked||state.closing;return false}
    const selectedPath=nodePath(state.snapshot.root,map.selected);
    const folded=[...map.collapsed].map(id=>nodePath(state.snapshot.root,id)).filter(Boolean);
    editor.remove();state.editor=null;map.editor=null;map.editing=null;state.draft=null;
    try{
      const snapshot=await call('ReparseDocument',state.snapshot.session);
      map.selected=nodeAtPath(snapshot.root,selectedPath)?.id||null;
      map.collapsed=new Set(folded.map(path=>nodeAtPath(snapshot.root,path)?.id).filter(Boolean));
      applySnapshot(snapshot);resetSourceInput();return true;
    }catch(error){banner(errorText(error));return false}
  })();try{return await finishing}finally{finishing=null}
}

function canNavigate(){
  if(state.fileDragging)return false;
  if(state.nodeDragging||addingChild||deletingNode||movingNode)return false;
  if(state.closing)return false;
  if(state.composing){toast('请先确认输入法中的文字。');return false}
  if(state.blocked){toast('请先处理写入提示，本地草稿仍保留在当前窗口。');return false}
  return true;
}
async function readyToNavigate(){
  if(!canNavigate())return false;
  await markdown.imageTask;
  if(state.snapshot&&!isMindMapPath(state.snapshot.path)&&!state.sourceOpen)markdown.flush();
  if(state.navigating&&!state.renamingMarkdown)setEditorsReadOnly();
  if(!await finishNode())return false;
  return state.queue.drain();
}
const workspaceMenu=createWorkspaceMenu({$,preview,call,getWorkspace:()=>state.workspace,isNavigating:()=>state.navigating,
  onWorkspaceRefresh:workspace=>{state.workspace=workspace;if(!state.fileDragging)updateSidebarTitle();$('workspace-name').textContent=workspace.name;$('workspace-detail').textContent=workspace.root;$('workspace-detail').title=workspace.root},
  chooseWorkspace,closeFileMenu:()=>fileActions.closeMenu(),toast,errorText
});
function closeWorkspaceMenu(...args){return workspaceMenu.close(...args)}
function refreshRecentWorkspaces(){return workspaceMenu.refresh()}
function refreshVisibleWorkspaceMenu(){return workspaceMenu.refreshVisible()}
function toggleWorkspaceMenu(){return workspaceMenu.toggle()}
async function chooseWorkspace(root,id){
  closeWorkspaceMenu(true);
  if(typeof root==='string'&&root===state.workspace?.root)return;
  if(preview){toast('请运行 OpenMind.app 选择本地工作区。');return}
  if(state.navigating)return;
  state.navigating=true;
  try{
    if(!await readyToNavigate())return;
    $('source-editor').readOnly=true;
    await split.withSaved(async()=>{
      const workspace=await (typeof root==='string'?call('OpenRecentWorkspace',id||root):call('SelectWorkspace'));
      if(workspace){await setWorkspace(workspace);await refreshRecentWorkspaces()}
    });
  }catch(e){banner(errorText(e))}finally{
    state.navigating=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
  }
}
async function setWorkspace(workspace,{preserveOutline=false}={}){
  mindHistory.clear();
  fileTree.closeSearch();
  state.workspace=workspace;state.snapshot=null;state.selectedDir='';state.expanded=new Set(['']);fileTree.invalidate();state.queue.reset();state.draft=null;state.sourceOpen=false;map.clear();markdown.clear();updateDocumentView();
  refreshFavoriteFiles();
  $('workspace-name').textContent=workspace.name;$('workspace-detail').textContent=workspace.root;$('workspace-detail').title=workspace.root;
  $('welcome').hidden=false;$('zoom-controls').hidden=true;$('source-editor').value='';$('document-title').textContent='选择一份 Markdown';$('error-banner').hidden=true;
  if(preserveOutline){closeWorkspaceMenu();updateSidebarTitle()}
  else setOutlineMode(false);
  renderOutline();await refreshTree();
}
let outlineMode=false;
const outline=createOutline({state,map,markdown,preview,$,readyToNavigate,toggleFocusMode,updateDocumentView,banner,errorText});
const mindOutlineActions=outline.actions;
function renderOutline(){outline.render()}
function updateOutlineCollapseButtons(){outline.syncCollapse()}
function focusOutline(...args){return outline.focus(...args)}
async function loadDocument(path,method='OpenDocument'){
  let snapshot;
  if(preview){
    const {previewDocuments}=await import('./preview.js');
    snapshot=previewDocuments.find(item=>item.path===path);
    if(!snapshot)throw new Error('预览文档不存在');
  }else snapshot=await call(method,path);
  state.queue.reset();state.draft=null;state.blocked=false;
  map.collapsed.clear();map.selected=null;$('error-banner').hidden=true;
  state.selectedDir=path.includes('/')?path.slice(0,path.lastIndexOf('/')):'';
  applySnapshot(snapshot,{resetView:true});resetSourceInput();
}
async function openDocument(path,{fromLink=false}={}){
  if(paneHost?.focusOther(workspacePath(state.snapshot?.workspaceRoot,path)))return;
  const inRight=!!split.path&&workspacePath(state.workspace?.root,path)===split.fullPath;
  if(inRight&&(fromLink||path!==split.path)){split.focus();return}
  if(inRight&&state.snapshot?.path===path){focusDocument();return}
  if(compactWindow&&isMindMapPath(path)){toast('请先通过右上角按钮返回主窗口，再打开思维导图。');return}
  if(state.navigating||state.closing)return;
  state.navigating=true;
  try{
    await externalCheck;
    if(!await readyToNavigate())return;
    if(inRight)await split.withSaved(()=>loadDocument(path));
    else await loadDocument(path,paneHost?'OpenRightLink':'OpenDocument');
  }
  catch(e){banner(errorText(e))}
  finally{state.navigating=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor}
}

async function openFavoriteDocument(path){
  if(path===workspacePath(state.workspace?.root,state.snapshot?.path)){focusDocument();return}
  if(path===split.fullPath){split.focus();return}
  if(preview){
    const prefix=state.workspace&&state.workspace.root.replace(/\/$/,'')+'/';
    if(prefix&&path.startsWith(prefix))await openDocument(path.slice(prefix.length),{fromLink:true});
    return;
  }
  if(compactWindow&&isMindMapPath(path)){toast('请先通过右上角按钮返回主窗口，再打开思维导图。');return}
  if(state.navigating||state.closing)return;
  state.navigating=true;
  try{
    await externalCheck;
    if(!await readyToNavigate())return;
    const result=await split.withSaved(()=>call('OpenFavoriteDocument',path));
    const workspaceChanged=state.workspace?.root!==result.workspace.root;
    if(workspaceChanged)await setWorkspace(result.workspace,{preserveOutline:true});
    else if(result.workspace.id&&result.workspace.id!==state.workspace?.id){
      state.workspace=result.workspace;
      $('workspace-name').textContent=result.workspace.name;$('workspace-detail').textContent=result.workspace.root;$('workspace-detail').title=result.workspace.root;
    }
    state.queue.reset();state.draft=null;state.blocked=false;
    map.collapsed.clear();map.selected=null;$('error-banner').hidden=true;
    state.selectedDir=result.snapshot.path.includes('/')?result.snapshot.path.slice(0,result.snapshot.path.lastIndexOf('/')):'';
    const parts=state.selectedDir.split('/').filter(Boolean);
    for(let i=1;i<=parts.length;i++)state.expanded.add(parts.slice(0,i).join('/'));
    applySnapshot(result.snapshot,{resetView:true});resetSourceInput();
    documentSearch.close(false);
    await refreshTree();await refreshRecentWorkspaces();
  }catch(error){banner('无法打开文件：'+errorText(error))}
  finally{state.navigating=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor}
}

const {render:refreshFavoriteFiles,syncViewer:syncFavoriteViewer}=bindFavoriteFiles({
  toggle:$('toggle-favorite-files'),list:$('favorite-files'),menu:$('favorite-context-menu'),star:$('remove-favorite'),favorites:favoriteFiles,
  current:()=>workspacePath(state.snapshot?.workspaceRoot,state.snapshot?.path),
  open(path){
    void openFavoriteDocument(path);
  }
});

async function copyDroppedFiles(parent,paths){
  const root=state.workspace?.root;
  if(!root){toast('请先选择工作区');return}
  if(state.navigating||state.closing||state.fileMoving||state.fileDragging||fileActions.active){toast('请稍后再拖入文件');return}
  const errors=[];
  for(const path of paths){
    try{await call('ImportMarkdown',root,parent,path)}
    catch(error){errors.push(errorText(error))}
  }
  if(state.workspace?.root!==root)return;
  if(errors.length<paths.length){
    state.expanded.add(parent);
    await refreshTree();
  }
  if(errors.length)toast(errors.join('；'));
}

const externalFiles=[];
let externalFilesReady=false,openingExternalFiles=null,externalFileRetry=null;
async function receiveExternalFiles(){
  try{
    externalFiles.push(...(await call('TakePendingFileOpens')||[]));
    if(externalFilesReady)await processExternalFiles();
  }catch(error){banner('无法接收系统打开请求：'+errorText(error))}
}
function processExternalFiles(){
  if(openingExternalFiles)return openingExternalFiles;
  clearTimeout(externalFileRetry);
  openingExternalFiles=(async()=>{
    while(externalFiles.length){
      if(state.navigating||state.checking||state.closing||state.blocked||state.composing||state.fileDragging||state.fileMoving||state.nodeDragging||addingChild||deletingNode||movingNode||switchingSettings||switchingCompactWindow||fileActions.active||document.querySelector('dialog[open]'))return;
      if(compactWindow&&!await setCompactWindow(false))return;
      if(!$('settings-page').hidden){
        await toggleSettings(false);
        if(!$('settings-page').hidden)return;
      }
      state.navigating=true;
      try{
        if(!await readyToNavigate())return;
        const path=externalFiles.shift();
        if(path===split.fullPath){split.focus();continue}
        const result=await split.withSaved(()=>call('OpenExternalDocument',path));
        if(state.workspace?.root!==result.workspace.root)await setWorkspace(result.workspace);
        state.queue.reset();state.draft=null;state.blocked=false;
        map.collapsed.clear();map.selected=null;$('error-banner').hidden=true;
        state.selectedDir=result.snapshot.path.includes('/')?result.snapshot.path.slice(0,result.snapshot.path.lastIndexOf('/')):'';
        const parts=state.selectedDir.split('/').filter(Boolean);
        for(let i=1;i<=parts.length;i++)state.expanded.add(parts.slice(0,i).join('/'));
        applySnapshot(result.snapshot,{resetView:true});resetSourceInput();
        setOutlineMode(true);documentSearch.close(false);
        await refreshTree();await refreshRecentWorkspaces();
      }catch(error){banner('无法打开文件：'+errorText(error))}
      finally{state.navigating=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor}
    }
  })().catch(error=>banner('无法打开文件：'+errorText(error))).finally(()=>{
    openingExternalFiles=null;
    if(externalFiles.length)externalFileRetry=setTimeout(()=>void processExternalFiles(),250);
  });
  return openingExternalFiles;
}

let externalCheck=null;
function checkExternal(){
  if(!externalCheck)externalCheck=readExternalChanges().finally(()=>{externalCheck=null});
  return externalCheck;
}
async function readExternalChanges(){
  if(peerEditing()||state.fileDragging||map.nodeDrag||preview||state.navigating||!state.snapshot||state.checking||addingChild||deletingNode||movingNode||state.queue.pending||state.blocked||state.composing||state.closing||finishing)return;
  state.checking=true;
  try{
    const snapshot=await call(paneHost?'CheckRightDocument':'CheckDocument');
    if(snapshot){
      if(state.composing){state.blocked=true;setEditorsReadOnly();banner('外部修改与输入法文字同时发生，请确认输入后保留草稿并重新读取。',true);return}
      if(state.queue.pending){state.blocked=true;setEditorsReadOnly();banner('外部修改与本地输入同时发生，请保留本地草稿后重新读取。',true);return}
      if(state.editor){state.editor.remove();state.editor=null;map.editor=null;map.editing=null;toast('外部文件已更新，导图已同步。')}
      state.draft=null;map.collapsed.clear();map.selected=null;applySnapshot(snapshot,{external:true});resetSourceInput();
    }
  }catch(error){banner('外部文件暂时不可读：'+errorText(error),true)}finally{state.checking=false}
}

async function toggleSource(open=!state.sourceOpen){
  if(compactWindow||switchingCompactWindow)return false;
  if(!state.snapshot||state.navigating||open&&!sourceViewEnabled)return false;
  const isMarkdown=!isMindMapPath(state.snapshot.path),source=$('source-editor');
  const selection=isMarkdown&&open?sourceSelection(markdown):null;
  const {selectionStart,selectionEnd,selectionDirection}=source;
  state.navigating=true;
  try{
    if(!await readyToNavigate())return false;
    state.sourceOpen=open;updateDocumentView();
    if(isMarkdown&&!open){
      markdown.load(state.snapshot.source,{session:state.snapshot.session,path:state.snapshot.path});
      // Vditor records its initial undo range on the next task after loading.
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(open){
      source.value=state.snapshot.source;sourceLines.refresh();resetSourceInput();source.focus();
      if(selection)restoreSourceSelection(source,selection);
    }
  }finally{
    state.navigating=false;updateDocumentView();source.readOnly=preview||state.blocked||state.closing||!!state.editor;
    map.schedule();documentSearch.refresh({jump:true,preserveView:isMarkdown});
  }
  if(isMarkdown&&!open)restoreBodySelection(markdown,source.value,selectionStart,selectionEnd,selectionDirection);
  return true;
}
function setSourceViewEnabled(enabled){
  sourceViewEnabled=enabled;
  if(!enabled)markdown.codeViewer?.showSource(false);
  if(!enabled&&state.sourceOpen){
    if(state.snapshot&&!isMindMapPath(state.snapshot.path))markdown.load(state.snapshot.source,{session:state.snapshot.session,path:state.snapshot.path});
    state.sourceOpen=false;
  }
  updateDocumentView();
}
const sidebarCollapse=createSidebarCollapse({sidebar:$('sidebar'),button:$('toggle-sidebar'),root:document.body,beforeChange:()=>{fileTreeDrag.cancel();closeWorkspaceMenu()}});
function setSidebarFontSize(value){$('sidebar').style.setProperty('--sidebar-font-size',value+'px')}
function setSidebarWidth(value){$('sidebar').style.setProperty('--sidebar-width',value+'px')}
function setSidebarResizeEnabled(enabled){
  const handle=$('sidebar-resizer');
  handle.hidden=!enabled;
  handle.setAttribute('aria-disabled',String(!enabled));
}
const settings=mountSettings({
  container:$('settings-options'),
  features:preferenceFields({
    sidebarCollapse,map,fileTreeHover,mindOutlineActions,renderOutline,setSourceViewEnabled,setSourceLineNumbers:sourceLines.setEnabled,
    setFileActionVisible(button,visible){
      $(button).hidden=!visible;
      if(button==='toggle-file-search'&&!visible&&!$('file-search').hidden)fileTree.closeSearch();
    },
    setHideExtensions:fileTree.setHideExtensions,
    setZoomControls(enabled){mindZoomControlsEnabled=enabled;updateDocumentView()},
    setSidebarFontSize,setSidebarWidth,setSidebarResizeEnabled,
    setPastePlainText(value){markdown.pastePlainText=value},
    setMindExportFormat(value){mindExportFormat=value;syncMarkdownView()},
    setMindExportPng(enabled){map.setExportPngEnabled(enabled);syncMarkdownView()},
    setImageStorageMode(value){mdImageStorageMode=value},
    setWordCountEnabled(enabled){mdWordCountEnabled=enabled;updateMarkdownWordCount()},
    setCompactWindowEnabled(enabled){mdCompactWindowEnabled=enabled;updateDocumentView()}
  }),
  storage:preview
    ?{load:async()=>({expandFileNameOnHover:false,mdCompactWindow:true,mdImageStorage:'base64',hideFileExtensions:false,mindNodeMaxWidth:340,sidebarFontSize:12,sidebarWidth:244,sidebarResize:false,mindMainNodeMark:true,mindSecondNodeMark:true,sidebarCollapse:true,mindOutlineFocus:true,mindOutlineCollapse:true,mindDoubleClickCreateMain:true,sourceView:true,mindZoomControls:true,mindCopyTree:true,mindExportPng:true}),save:async()=>{}}
    :{load:()=>call('GetSettings'),save:value=>call('SaveSettings',value)}
});
bindSidebarResize({
  sidebar:$('sidebar'),
  handle:$('sidebar-resizer'),
  onResize:setSidebarWidth,
  onCommit:value=>settings.setNumber('sidebarWidth',value)
});
$('choose-workspace').onclick=toggleWorkspaceMenu;
function updateSidebarTitle(){
  const title=outlineMode?'大纲':state.workspace?.name||'文件';
  $('sidebar-title').textContent=title;$('sidebar-title').title=title;
}
function setOutlineMode(enabled){
  fileTreeDrag.cancel();
  map.closeNodeMenu();
  closeWorkspaceMenu();outlineMode=enabled;
  if(enabled)fileTree.closeSearch();
  $('file-tree').hidden=outlineMode;$('document-outline').hidden=!outlineMode;$('file-actions').hidden=outlineMode;updateSidebarTitle();
  const button=$('toggle-outline'),label=outlineMode?'切换到文件':'切换到大纲';button.setAttribute('aria-pressed',String(outlineMode));button.setAttribute('aria-label',label);button.title=label+'（⌘L）';
  sidebarCollapse.expand();
}
$('toggle-outline').onclick=()=>{if(!paneHost&&!compactWindow&&!switchingCompactWindow)setOutlineMode(!outlineMode)};
function handleSidebarShortcut(event){
  if(compactWindow||switchingCompactWindow||document.body.classList.contains('settings-open')||document.querySelector('dialog[open]'))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if(event.repeat)return;
  if(event.altKey)sidebarCollapse.toggle();
  else setOutlineMode(!outlineMode);
}
document.addEventListener('keydown',event=>{
  if(event.code!=='KeyL'||!event.metaKey||event.ctrlKey||event.shiftKey||event.defaultPrevented||event.isComposing||event.keyCode===229||state.composing)return;
  if(paneHost){
    if(!document.querySelector('dialog[open]'))paneHost.handleSidebarShortcut(event);
  }else handleSidebarShortcut(event);
},true);
function toggleCurrentSource(){
  const viewer=markdown.codeViewer;
  if(!viewer?.isOpen)return toggleSource();
  if(state.navigating||!sourceViewEnabled||switchingCompactWindow)return;
  viewer.showSource(!viewer.sourceOpen);
  if(!viewer.sourceOpen)$('toggle-source').focus({preventScroll:true});
}
$('toggle-source').onclick=toggleCurrentSource;
$('toggle-source').addEventListener('keydown',event=>{
  if(event.key==='Escape'&&markdown.codeViewer?.isOpen){
    event.preventDefault();event.stopPropagation();markdown.codeViewer.dismiss(true);
  }
});
document.addEventListener('keydown',event=>{
  if(!event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||event.key!=='/')return;
  if(event.defaultPrevented||event.isComposing||event.keyCode===229||state.composing)return;
  if(!state.snapshot||isMindMapPath(state.snapshot.path)||!sourceViewEnabled||(compactWindow&&!markdown.codeViewer?.isOpen)||switchingCompactWindow)return;
  if(document.body.classList.contains('settings-open')||document.querySelector('dialog[open]'))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if(!event.repeat)void toggleCurrentSource();
},true);
$('markdown-editor').addEventListener('click',event=>{
  const link=event.target.closest('a'),inline=event.target.closest('[data-type="a"]');
  if(!link&&(!inline||!event.metaKey&&!event.ctrlKey))return;
  event.preventDefault();event.stopPropagation();
  const href=link?link.getAttribute('href'):inline.querySelector('.vditor-ir__marker--link')?.textContent;if(!href||!state.snapshot)return;
  const base=documentAssetBase(state.snapshot.session,state.snapshot.path);
  try{
    const url=new URL(href,new URL(base,location.href));
    const target=markdownLinkTarget(href,base);
    if(target){void openDocument(target,{fromLink:true}).then(()=>{if(state.snapshot?.path===target&&!isMindMapPath(target))markdown.focusAnchor(url.hash)});return}
    if(url.hash&&url.origin===location.origin){markdown.focusAnchor(url.hash);return}
    if(['http:','https:','mailto:'].includes(url.protocol)){if(native)(paneHost?parent:window).runtime.BrowserOpenURL(url.href);else window.open(url.href,'_blank','noopener');return}
    toast('当前链接无法打开。');
  }catch{toast('当前链接无法打开。')}
},true);
const syncMarkdownZoom=bindMarkdownZoom($('markdown-page'),$('markdown-font-size'),{
  compact:()=>compactWindow,
  blocked:()=>state.composing||markdown.codeViewer?.isOpen||document.body.classList.contains('settings-open')||document.querySelector('dialog[open]')
});
$('zoom-in').onclick=()=>map.zoom(1.15);$('zoom-out').onclick=()=>map.zoom(1/1.15);$('fit-map').onclick=()=>map.fit();
document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.isComposing||state.composing||event.keyCode===229||!event.metaKey||event.ctrlKey||event.altKey||!state.snapshot||!isMindMapPath(state.snapshot.path)||state.nodeDragging||document.body.classList.contains('settings-open')||document.querySelector('dialog[open]'))return;
  const step=(event.key==='+'||event.key==='=') ? .05 : event.key==='-'&&!event.shiftKey ? -.05 : 0;
  if(!step)return;
  event.preventDefault();
  map.zoom((map.scale+step)/map.scale);
});
$('dismiss-error').onclick=()=>{if(state.blocked)toast('写入已暂停，请先保留草稿并重新读取。');else $('error-banner').hidden=true};
$('document-title').ondblclick=()=>{if(state.snapshot&&!compactWindow)void call(paneHost?'RevealRightDocument':'RevealDocument',state.snapshot.path).catch(e=>toast(errorText(e)))};
$('reload-document').onclick=async()=>{
  if(!state.snapshot)return;
  try{
    await state.queue.drain();const recovery=await preserveDraft();const path=state.snapshot.path;
    const snapshot=await call(paneHost?'ReloadRightDocument':'OpenDocument',path);
    state.editor?.remove();state.editor=null;map.editor=null;map.editing=null;state.blocked=false;state.queue.reset();state.draft=null;map.collapsed.clear();
    applySnapshot(snapshot,{external:true});resetSourceInput();$('error-banner').hidden=true;toast('已重新读取文件。本地草稿已保留到恢复目录。');state.recoveryPath=recovery;
  }catch(error){banner(errorText(error)+'；窗口中的本地内容仍被保留。',true)}
};

const documentKind=mountDocumentKind($('document-kind-field'),$('create-dialog'));
let createDirectory=false,createParent='';
async function beginCreate(directory,parent=state.selectedDir){if(state.navigating||state.checking||state.closing||document.querySelector('dialog[open]'))return;if(preview){toast('只读预览不能创建文件。');return}if(!state.workspace){await chooseWorkspace();if(!state.workspace)return;parent=''}if(!await readyToNavigate())return;createDirectory=directory;createParent=parent;$('create-title').textContent=directory?'新建文件夹':'新建 Markdown';$('document-kind-field').hidden=directory;documentKind.reset();$('create-location').textContent='位置：'+state.workspace.name+'/'+createParent;$('entry-name').value='';$('entry-name').placeholder=directory?'文件夹名称':'文档名称';$('create-error').textContent='';$('create-dialog').showModal();$('entry-name').focus()}
$('new-file').onclick=()=>void beginCreate(false);$('new-folder').onclick=()=>void beginCreate(true);$('cancel-create').onclick=()=>$('create-dialog').close();
$('create-form').onsubmit=async event=>{event.preventDefault();const submit=event.submitter;submit.disabled=true;try{const name=createDirectory?$('entry-name').value:newDocumentName($('entry-name').value,$('create-form').elements.namedItem('document-kind').value==='mindmap');const path=await call('CreateEntry',createParent,name,createDirectory);$('create-dialog').close();state.expanded.add(createParent);await refreshTree();if(!createDirectory)await openDocument(path)}catch(error){$('create-error').textContent=errorText(error)}finally{submit.disabled=false}};

let switchingSettings=false;
let workspaceFocus=null;
async function toggleSettings(open=$('settings-page').hidden){
  if(compactWindow||switchingCompactWindow)return;
  if(switchingSettings||state.closing)return;
  const page=$('settings-page');
  if(!open){
    if(page.hidden)return;
    switchingSettings=true;
    try{
      if(page.contains(document.activeElement))document.activeElement.blur();
      await settings.flush();await split.refreshSettings();
      if(state.closing)return;
      page.hidden=true;document.body.classList.remove('settings-open');
      updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor;
      map.render();
      const restoredFocus=workspaceFocus?.matches('.mind-node')&&!workspaceFocus.isConnected?map.elements.get(workspaceFocus.dataset.id):workspaceFocus;
      const target=restoredFocus?.isConnected&&restoredFocus.getClientRects().length?restoredFocus:state.snapshot&&!isMindMapPath(state.snapshot.path)?markdown.editable:$('canvas');
      target.focus({preventScroll:true});workspaceFocus=null;
    }finally{switchingSettings=false}
    return;
  }
  if(state.navigating||state.checking||document.querySelector('dialog[open]'))return;
  switchingSettings=true;state.navigating=true;++editRequest;
  const previousFocus=document.activeElement;
  try{
    if(!await readyToNavigate())return;
    await split.withSaved(()=>{
      workspaceFocus=previousFocus;
      closeWorkspaceMenu();
      document.body.classList.add('settings-open');page.hidden=false;page.focus({preventScroll:true});
      documentSearch.close(false);
    });
  }catch(error){banner(errorText(error))}
  finally{switchingSettings=false;state.navigating=false;if(page.hidden){updateDocumentView();$('source-editor').readOnly=preview||state.blocked||state.closing||!!state.editor}}
}
$('back-from-settings').onclick=()=>void toggleSettings(false);
document.addEventListener('keydown',event=>{
  if(event.key!=='F12'||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  event.preventDefault();event.stopPropagation();
  if(!event.repeat&&!event.isComposing)void (paneHost?paneHost.toggleSettings():toggleSettings());
},true);
document.addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s')event.preventDefault()});
async function closeApp(windowOnly=false){
  try { await split.withSaved(()=>finishAppClose(windowOnly)) }
  catch(error){toast(errorText(error))}
}
async function finishAppClose(windowOnly){
  if(switchingCompactWindow){toast('正在切换窗口，请稍后再关闭。');return}
  if(state.fileDragging||state.fileMoving){toast('正在移动文件，请稍后再退出。');return}
  if(fileActions.active){toast('请先完成或取消文件操作，再退出。');return}
  if(state.nodeDragging||addingChild||deletingNode||movingNode){toast('正在处理节点，请稍后再退出。');return}
  if(state.closing)return;state.closing=true;
  await markdown.imageTask;
  const selection=window.getSelection();
  const markdownSelection=windowOnly&&document.activeElement===markdown.editable&&selection?.rangeCount&&markdown.editable.contains(selection.anchorNode)&&markdown.editable.contains(selection.focusNode)?selection.getRangeAt(0).cloneRange():null;
  const restoreMarkdownSelection=()=>{
    if(!markdownSelection||markdown.readOnly||!markdown.editable.contains(markdownSelection.startContainer)||!markdown.editable.contains(markdownSelection.endContainer))return;
    const scroll=markdown.scrollElement.scrollTop;
    markdown.editable.focus({preventScroll:true});selection.removeAllRanges();selection.addRange(markdownSelection);
    markdown.scrollElement.scrollTop=scroll;
  };
  try{document.activeElement?.blur();await new Promise(resolve=>setTimeout(resolve,0));if(state.composing){state.closing=false;toast('请先确认输入法中的文字再退出。');return}if(state.snapshot&&!isMindMapPath(state.snapshot.path)&&!state.sourceOpen)markdown.flush();setEditorsReadOnly();await settings.flush();await state.queue.drain();if(state.blocked||state.queue.failed)await preserveDraft();await call(windowOnly?'FinishWindowClose':'FinishClose');if(windowOnly){state.closing=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||!!state.editor;restoreMarkdownSelection()}}
  catch(error){state.closing=false;updateDocumentView();$('source-editor').readOnly=preview||state.blocked||!!state.editor;restoreMarkdownSelection();banner('暂时无法退出：'+errorText(error)+'。请保留窗口并处理错误。',state.blocked)}
}

await Promise.all([settings.ready,markdown.ready]);
markdown.codeViewer=bindCodeViewer(markdown.container,markdown.editable,(body,source)=>markdown.replaceCodeSource(body,source),exportMermaidPng,syncMarkdownView);
const tableActions=markdown.tableActions=new TableActions(markdown);
if(paneHost){
  let locked=false;
  paneHost.attachPane({
    sharedView,
    get path(){return state.snapshot?.path},
    get fullPath(){return workspacePath(state.snapshot?.workspaceRoot,state.snapshot?.path)},
    load:path=>loadDocument(path,'OpenRightDocument'),focus:focusDocument,check:checkExternal,refreshSettings:settings.reload,
    async lock(){
      if(state.navigating||state.closing||document.querySelector('dialog[open]'))return false;
      locked=true;state.navigating=true;
      await externalCheck;
      return readyToNavigate();
    },
    unlock(){
      if(!locked)return;
      locked=false;state.navigating=false;updateDocumentView();
      $('source-editor').readOnly=preview||state.blocked||!!state.editor;
    }
  });
}else if(native){
  bindExternalDrop({
    tree:$('file-tree'),root:$('sidebar-title').parentElement,editor:$('workspace-page'),
    onOpen:paths=>{externalFiles.push(...paths);if(externalFilesReady)void processExternalFiles()},
    onCopy:copyDroppedFiles,onError:toast
  });
  window.runtime.EventsOn('workspace:changed',()=>{void refreshTree();void checkExternal();split.check();refreshVisibleWorkspaceMenu()});
  window.runtime.EventsOn('document:check',()=>{void checkExternal();split.check();refreshVisibleWorkspaceMenu()});
  window.runtime.EventsOn('app:closing',()=>void closeApp());
  window.runtime.EventsOn('window:closing',()=>void closeApp(true));
  window.runtime.EventsOn('document:open-requested',()=>void receiveExternalFiles());
  await receiveExternalFiles();
  window.addEventListener('focus',()=>{void refreshTree();void checkExternal();split.check();refreshVisibleWorkspaceMenu()});
  if(!externalFiles.length){
    try{const workspace=await call('RestoreWorkspace');if(workspace)await setWorkspace(workspace)}catch(error){banner('上次的工作区暂时不可用，请重新选择文件夹。'+errorText(error))}
  }
  externalFilesReady=true;
  await call('FrontendReady');
  await receiveExternalFiles();
  window.runtime.WindowShow();
}else{
  const {previewSnapshot,previewDocuments}=await import('./preview.js');
  state.workspace={root:'只读界面预览',name:'我的知识库'};
  fileTree.setPreviewEntries(previewDocuments.map(snapshot=>({path:snapshot.path,name:snapshot.path,directory:false})));
  $('workspace-name').textContent='我的知识库';$('workspace-detail').textContent='界面预览 · 不读写磁盘';
  applySnapshot(previewSnapshot,{resetView:true});resetSourceInput();
}

if(!paneHost)try{await refreshRecentWorkspaces()}catch(error){banner('读取快捷文件夹失败：'+errorText(error))}
