import { addLayer, createCel, type Cel } from '@pixelforge/core';
import type { Editor } from '../../editor';
import { drawThumbnail } from '../../render/thumbnail';
import { el, iconButton } from '../dom';
import { ICONS } from '../icons';

const THUMB = 40;

/**
 * Phone layout row above the tools: the layers of the current frame (top layer
 * first, as they are seen), a new-layer button and the layer settings button,
 * with "Capa N" above.
 */
export function mountLayerStrip(container: HTMLElement, editor: Editor, openLayers: () => void): HTMLElement {
  const list = el('div', { class: 'm-thumbs', role: 'group', 'aria-label': 'Capas del fotograma' });
  const add = iconButton('Nueva capa', null, ICONS['plus'] ?? '', () => {
    const index = editor.project.layers.findIndex((l) => l.id === editor.activeLayerId);
    const { command, layer } = addLayer(editor.project, index + 1);
    editor.run(command);
    editor.selectLayer(layer.id);
  });
  add.classList.add('m-square');
  const settings = iconButton('Capas: opacidad, modo, nombre y orden', null, ICONS['wrench'] ?? '', openLayers);
  settings.classList.add('m-round');
  const label = el('div', { class: 'm-strip-label m-layer-label', 'aria-live': 'polite' });
  container.append(el('div', { class: 'm-row' }, list, add, settings));

  // An empty cel to draw for layers that have nothing on this frame.
  let blank: Cel = createCel(1, 1);

  const render = (): void => {
    const { layers, width, height } = editor.project;
    if (blank.width !== width || blank.height !== height) blank = createCel(width, height);
    const items = [...layers].reverse().map((layer) => {
      const active = layer.id === editor.activeLayerId;
      const item = el('button', {
        type: 'button',
        class: `m-thumb${active ? ' active' : ''}${layer.visible ? '' : ' hidden-layer'}`,
        'aria-label': `Capa ${layer.name}`,
        'aria-pressed': String(active),
      });
      const canvas = el('canvas', { width: THUMB, height: THUMB });
      drawThumbnail(canvas, editor.frame.cels[layer.id] ?? blank);
      item.append(canvas);
      item.addEventListener('click', () => editor.selectLayer(layer.id));
      return item;
    });
    list.replaceChildren(...items);
    label.textContent = editor.layer.name;
  };

  editor.subscribe((kind) => {
    if (kind === 'structure' || kind === 'project' || kind === 'selection' || kind === 'history') render();
  });
  render();
  return label;
}
