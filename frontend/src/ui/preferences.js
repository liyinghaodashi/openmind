export function preferenceFields({sidebarCollapse,map,fileTreeHover,mindOutlineActions,renderOutline,
  setFileActionVisible,setHideExtensions,setSourceViewEnabled,setSourceLineNumbers,setZoomControls,setCompactWindowEnabled,setWordCountEnabled,setSidebarFontSize,setSidebarWidth,setSidebarResizeEnabled,setImageStorageMode,setMindExportFormat,setMindExportPng,setPastePlainText}) {
  const fileActionSettings = [
    ['showFileSearchButton', 'toggle-file-search', '搜索文件名'],
    ['showNewFolderButton', 'new-folder', '新建文件夹'],
    ['showNewFileButton', 'new-file', '新建文件']
  ].map(([id, button, label]) => ({
    id, group:'通用设置', label:`显示「${label}」按钮`, description:`在文件树顶部显示「${label}」按钮。`,
    default:false, enable:()=>setFileActionVisible(button,true), disable:()=>setFileActionVisible(button,false)
  }));
  return [sidebarCollapse,...fileActionSettings,{
    id:'hideFileExtensions',group:'通用设置',label:'隐藏文件后缀',description:'文件树隐藏 .md、.markdown 和 .mind.md 后缀。',
    enable:()=>setHideExtensions(true),disable:()=>setHideExtensions(false)
  },{
    id:'sidebarFontSize',group:'通用设置',label:'侧边栏字体大小',description:'调整文件树和文档大纲的字体大小，默认 12px。',
    type:'number',min:10,max:24,default:12,select:value=>setSidebarFontSize(value)
  },{
    id:'sidebarWidth',group:'通用设置',label:'侧边栏宽度',description:'调整侧边栏宽度，默认 244px。',
    type:'number',min:180,max:480,default:244,select:value=>setSidebarWidth(value)
  },{
    id:'sidebarResize',group:'通用设置',label:'启用侧边栏拖动调整',description:'开启后可拖动侧边栏右边缘调整宽度，默认关闭。',
    default:false,enable:()=>setSidebarResizeEnabled(true),disable:()=>setSidebarResizeEnabled(false)
  },{
    id:'expandFileNameOnHover',group:'通用设置',label:'悬停展开文件名',description:'名称显示省略号时，悬停可让文字和背景向右展开，适用于文件和文件夹。',
    enable:()=>fileTreeHover.setEnabled(true),disable:()=>fileTreeHover.setEnabled(false)
  },{
    id:'sourceView',group:'通用设置',label:'启用原文功能',description:'在 mind 和 md 模式中显示「原文」按钮，关闭后返回导图或正文。',
    enable:()=>setSourceViewEnabled(true),disable:()=>setSourceViewEnabled(false)
  },{
    id:'sourceLineNumbers',group:'通用设置',label:'显示原文行号',description:'在 mind 和 md 模式的原文左侧显示行号。',
    default:true,enable:()=>setSourceLineNumbers(true),disable:()=>setSourceLineNumbers(false)
  },{
    id:'mindNodeMaxWidth',group:'mind模式',label:'节点最大宽度',description:'文本换行宽度，默认 340px；数值越大，每行可显示的文字越多。',
    type:'number',min:160,max:1600,default:340,select:value=>map.setNodeMaxWidth(value)
  },{
    id:'mindMainNodeMark',group:'mind模式',label:'主节点标记',description:'显示主节点背景，关闭后保留特殊字体。',
    enable:()=>map.setNodeMark('main',true),disable:()=>map.setNodeMark('main',false)
  },{
    id:'mindSecondNodeMark',group:'mind模式',label:'二级节点标记',description:'显示二级节点背景，关闭后保留特殊字体。',
    enable:()=>map.setNodeMark('second',true),disable:()=>map.setNodeMark('second',false)
  },{
    id:'mindZoomControls',group:'mind模式',label:'显示缩放控件',description:'在 mind 模式的右下角显示缩小、缩放比例、放大和适应窗口控件。',
    enable:()=>setZoomControls(true),disable:()=>setZoomControls(false)
  },{
    id:'mindExportPng',group:'mind模式',label:'启用导出 PNG',description:'关闭后，顶部按钮始终导出 HTML，画布右键菜单隐藏 PNG。',
    enable:()=>setMindExportPng(true),disable:()=>setMindExportPng(false)
  },{
    id:'mindExportFormat',group:'mind模式',label:'默认导出格式',description:'点击顶部导出按钮时使用的格式。',default:'html',options:[
      {value:'html',label:'HTML'},
      {value:'png',label:'PNG'}
    ],select:setMindExportFormat
  },{
    id:'mindCopyTree',group:'mind模式',label:'启用复制树',description:'在节点右键菜单中显示「复制树」，复制当前节点及全部子节点的 Markdown。⌘C 仅复制当前节点文本。',
    enable:()=>{map.copyTreeEnabled=true},disable:()=>{map.copyTreeEnabled=false;map.closeNodeMenu()}
  },{
    id:'mindOutlineFocus',group:'mind模式',label:'显示大纲聚焦按钮',description:'在 mind 模式的侧面大纲中显示聚焦按钮。',
    enable:()=>{mindOutlineActions.focus=true;renderOutline()},disable:()=>{mindOutlineActions.focus=false;renderOutline()}
  },{
    id:'mindOutlineCollapse',group:'mind模式',label:'显示大纲折叠按钮',description:'在 mind 模式的侧面大纲中显示折叠按钮。',
    enable:()=>{mindOutlineActions.collapse=true;renderOutline()},disable:()=>{mindOutlineActions.collapse=false;renderOutline()}
  },{
    id:'mindDoubleClickCreateMain',group:'mind模式',label:'双击新建一级节点',description:'在 mind 模式中双击画布空白处新建一级节点。',
    enable:()=>{map.doubleClickCreateMain=true},disable:()=>{map.doubleClickCreateMain=false}
  },{
    id:'mdPastePlainText',group:'md模式',label:'粘贴为纯文本',description:'粘贴文字时去掉来源的字体、颜色和背景。',
    default:true,enable:()=>setPastePlainText(true),disable:()=>setPastePlainText(false)
  },{
    id:'mdImageStorage',group:'md模式',label:'图片存储方式',description:'粘贴图片时使用内嵌 AVIF Base64，或使用文档专属的 .assets 文件夹。',options:[
      {value:'base64',label:'内嵌 Base64'},
      {value:'assets',label:'.assets 文件夹'}
    ],select:value=>setImageStorageMode(value)
  },{
    id:'mdWordCount',group:'md模式',label:'显示字数',default:true,description:'在正文和导出的 HTML 右下角显示字数，按文字和数字逐字统计，忽略标点和空白。',
    enable:()=>setWordCountEnabled(true),disable:()=>setWordCountEnabled(false)
  },{
    id:'mdCompactWindow',group:'md模式',label:'启用便签小窗',description:'在 md 模式中显示便签小窗入口，可在置顶小窗中编辑文档。',
    enable:()=>setCompactWindowEnabled(true),disable:()=>setCompactWindowEnabled(false)
  }];
}
