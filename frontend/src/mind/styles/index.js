import {stylesheetText} from '../../ui/colors.js';
import {createTextMeasurer} from './text-metrics.js';
import {ProcessonRenderer} from './processon/renderer.js';

export function createMindRenderer(options) {
  const doc = options.canvas.ownerDocument;
  return new ProcessonRenderer({
    ...options,
    measureText: createTextMeasurer(doc),
    getPaletteCss: () => stylesheetText('/styles/colors.css', doc)
  });
}
