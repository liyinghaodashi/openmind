export function stylesheetText(path, doc = document) {
  const sheet = [...doc.styleSheets].find(sheet => sheet.href && new URL(sheet.href).pathname === path);
  if (!sheet) throw new Error(`无法读取样式表 ${path}`);
  return [...sheet.cssRules].map(rule => rule.cssText).join('\n');
}

export function colorValue(name, styles = getComputedStyle(document.documentElement)) {
  const value = styles.getPropertyValue(name).trim();
  if (!value) throw new Error(`未定义颜色 ${name}`);
  return value;
}
