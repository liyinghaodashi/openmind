try {
  const assert=(ok,message)=>{if(!ok)throw Error(message)};
  Object.assign(window.__mindRules.settings,{mindExportPng:true,mdImageStorage:'base64'});
  await settings.reload();
  applySnapshot(await call('OpenDocument','颜色.mind.md'),{resetView:true});
  const button=$('export-document'),png=$('setting-mindExportFormat-png');
  const saved=[];
  native.SaveHTML=async(name,html)=>{assert(html.includes('map-data'),'HTML 数据');saved.push(name);return true};
  native.SavePNG=async(name,data)=>{assert(data.startsWith('data:image/png;base64,'),'PNG 数据');saved.push(name)};
  assert($('setting-mindExportFormat-html').checked && button.getClientRects().length && button.title==='导出为 HTML','默认 HTML');
  await button.onclick();
  assert(saved.join()==='颜色.html','默认直接保存 HTML');
  png.click();
  await settings.flush();
  assert(window.__mindRules.settings.mindExportFormat==='png' && button.title==='导出为 PNG','切换 PNG');
  await settings.reload();
  assert(png.checked,'重新加载 PNG 设置');
  await button.onclick();
  assert(saved[1]==='颜色.png','直接保存 PNG');
  $('setting-mindExportPng').click();
  await settings.flush();
  await button.onclick();
  assert(saved[2]==='颜色.html' && button.title==='导出为 HTML','禁用 PNG 后回退 HTML');
  $('setting-mindExportPng').click();
  await settings.flush();
  assert(button.title==='导出为 PNG','恢复 PNG 偏好');
  $('setting-mindExportFormat-html').click();
  await settings.flush();
  await button.onclick();
  assert(saved[3]==='颜色.html','切回 HTML');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Mind 顶部导出'});
} catch(error) {
  window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message+'\n'+error.stack});
}
