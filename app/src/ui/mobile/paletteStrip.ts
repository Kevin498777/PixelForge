import { hexToPacked } from '@pixelforge/core';
import type { Editor } from '../../editor';
import { el, swatchBackground } from '../dom';

/** Two rows of the project's palette at the top of the phone layout; a tap picks the color. */
export function mountPaletteStrip(container: HTMLElement, editor: Editor): void {
  const render = (): void => {
    const swatches = editor.project.palette.map((hex) => {
      const swatch = el('button', {
        type: 'button',
        class: 'm-swatch',
        'aria-label': `Color ${hex}`,
        'aria-pressed': String(hexToPacked(hex) === editor.primary),
      });
      swatch.style.background = swatchBackground(hex);
      swatch.addEventListener('click', () => editor.setColor('primary', hexToPacked(hex)));
      return swatch;
    });
    container.replaceChildren(...swatches);
  };
  editor.subscribe((kind) => {
    if (kind === 'colors' || kind === 'project' || kind === 'structure' || kind === 'history') render();
  });
  render();
}
