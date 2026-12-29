try {
  const assert=(ok,message)=>{if(!ok)throw Error(message)};
  applySnapshot(await call('OpenDocument','颜色.mind.md'),{resetView:true});
  const button=$('export-document'),dialog=$('mind-export-dialog');
  const saved=[];
  native.SaveHTML=async(name,html)=>{assert(html.includes('map-data'),'HTML 数据');saved.push(name);return true};
  native.SavePNG=async(name,data)=>{assert(data.startsWith('data:image/png;base64,'),'PNG 数据');saved.push(name)};
  assert(button.getClientRects().length && button.title==='导出思维导图','顶部入口');
  let done=button.onclick();
  assert(dialog.open && document.activeElement.value==='png','默认选中 PNG');
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert(document.activeElement.value==='html','方向键选择 HTML');
  document.activeElement.click();
  await done;
  assert(saved.join()==='颜色.html','保存 HTML');
  done=button.onclick();
  dialog.close();
  await done;
  assert(saved.length===1,'取消不应保存');
  done=button.onclick();
  dialog.querySelector('[value=png]').click();
  await done;
  assert(saved[1]==='颜色.png','保存 PNG '+$('toast').textContent);
  map.setExportPngEnabled(false);
  done=button.onclick();
  assert(!dialog.open,'禁用 PNG 后跳过选择');
  await done;
  assert(saved[2]==='颜色.html','直接导出 HTML');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Mind 顶部导出'});
} catch(error) {
  window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message+'\n'+error.stack});
}
