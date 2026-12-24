try {
  const assert=(ok,message)=>{if(!ok)throw Error(message)};
  const button=$('publish-snapshot'),list=$('snapshot-list');
  const pages=[];
  let opened,copied;
  window.runtime.BrowserOpenURL=url=>opened=url;
  window.runtime.ClipboardSetText=async url=>{copied=url;return true};
  native.PublishSnapshot=async(path,html)=>{
    const link={path,html,url:'http://192.168.1.2:1234/'+pages.length};
    pages.push(link);
    return link;
  };
  native.ListSnapshots=async()=>pages;
  native.StopSnapshot=async url=>pages.splice(pages.findIndex(p=>p.url===url),1);
  const snapshot=await call('OpenDocument','颜色.mind.md');
  applySnapshot(snapshot,{resetView:true});
  assert(!button.hidden,'Mind 入口');
  await button.onclick();
  assert(pages[0]?.html.includes('map-data')&&opened===pages[0].url,'Mind 快照 '+$('toast').textContent);
  applySnapshot({...snapshot,path:'测试.md',source:'# 示例\n\n内容'},{resetView:true});
  assert(!button.hidden,'MD 入口');
  await button.onclick();
  assert(pages[1]?.html.includes('示例')&&!new DOMParser().parseFromString(pages[1].html,'text/html').querySelector('[contenteditable],script,textarea')&&opened===pages[1].url,'MD 快照');
  button.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setTimeout(resolve,30));
  const items=list.querySelector('.snapshot-items');
  assert(!list.hidden&&items.children.length===2&&!items.querySelector('strong'),'代理列表');
  const anchor=button.getBoundingClientRect(),panel=list.getBoundingClientRect();
  const tip=getComputedStyle(list,'::before');
  assert(panel.top>anchor.bottom&&parseFloat(tip.height)>0,'列表上方尖角');
  assert(Math.abs(panel.left+parseFloat(tip.left)-anchor.left-anchor.width/2)<1,'尖角对准地球图标');
  assert(Math.abs(panel.left+panel.width/2-anchor.left-anchor.width/2)<1,'列表居中');
  const row=items.lastElementChild;
  assert(row.children[0].textContent==='测试.md','文档名');
  await row.children[1].onclick();
  assert(copied===opened,'复制链接');
  await row.children[2].onclick();
  assert(pages.length===1&&list.querySelector('.snapshot-items').children.length===1,'停止代理');
  await list.querySelector('button').onclick();
  assert(list.hidden&&opened===pages[0].url,'重新打开');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: 局域网快照及管理菜单'});
} catch(error) {
  window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message+'\n'+error.stack});
}
