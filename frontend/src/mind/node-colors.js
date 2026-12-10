import {colorValue} from '../ui/colors.js';

const presets = [
  ['红', '--color-node-red'],
  ['绿', '--color-node-green'],
  ['黄', '--color-node-yellow'],
  ['蓝', '--color-node-blue']
];

export function nodeColors(styles = getComputedStyle(document.documentElement)) {
  return presets.map(([name, token]) => ({name, hex: colorValue(token, styles).toUpperCase()}));
}
