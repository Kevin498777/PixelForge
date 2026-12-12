import { addFrame, compositeFrame, packedToHex, type Frame } from '@pixelforge/core';
import type { Editor } from '../../editor';
import type { Player } from '../../playback/player';
import { drawThumbnail } from '../../render/thumbnail';
import { el, iconButton, swatchBackground } from '../dom';
import { ICONS } from '../icons';

const THUMB = 40;

export interface FrameStripActions {
  /** Opens the color and palette section of the side panel. */
  openColor: () => void;
  /** Shows or hides the full timeline (duplicate, delete, FPS, tags, onion skin). */
  toggleTimeline: () => boolean;
}

/**
 * Phone layout row under the palette: current color, new frame, frame thumbnails,
 * play and the timeline button, with "Fotograma N / M" below.
 */
export function mountFrameStrip(
  container: HTMLElement,
  editor: Editor,
  player: Player,
  actions: FrameStripActions,
): void {
  const color = el('button', {
    type: 'button',
    class: 'm-current-color',
    'aria-label': 'Color actual: abrir color y paleta',
  });
  color.addEventListener('click', actions.openColor);
  const add = iconButton('Nuevo frame', null, ICONS['plus'] ?? '', () => {
    editor.run(addFrame(editor.project, editor.frameIndex + 1).command);
    editor.selectFrame(editor.frameIndex + 1);
  });
  add.classList.add('m-square');
  const list = el('div', { class: 'm-thumbs', role: 'group', 'aria-label': 'Fotogramas' });
  const play = iconButton('Reproducir', null, ICONS['play'] ?? '', () => player.toggle());
  play.classList.add('m-round');
  const settings = iconButton('Línea de tiempo: duplicar, borrar, FPS y tags', null, ICONS['wrench'] ?? '', () =>
    settings.setAttribute('aria-expanded', String(actions.toggleTimeline())),
  );
  settings.classList.add('m-round');
  settings.setAttribute('aria-expanded', 'false');
  settings.setAttribute('aria-controls', 'timeline');
  const label = el('div', { class: 'm-strip-label', 'aria-live': 'polite' });
  container.append(el('div', { class: 'm-row' }, color, add, list, play, settings), label);

  // Thumbnails are cached per frame object, like the timeline does.
  const thumbs = new WeakMap<Frame, HTMLCanvasElement>();
  const thumbnail = (index: number): HTMLCanvasElement => {
    const frame = editor.project.frames[index] as Frame;
    let canvas = thumbs.get(frame);
    if (!canvas) {
      canvas = el('canvas', { width: THUMB, height: THUMB });
      drawThumbnail(canvas, compositeFrame(editor.project, index));
      thumbs.set(frame, canvas);
    }
    return canvas;
  };

  const renderList = (): void => {
    const items = editor.project.frames.map((_, i) => {
      const item = el('button', {
        type: 'button',
        class: `m-thumb${i === editor.frameIndex ? ' active' : ''}`,
        'aria-label': `Fotograma ${i + 1}`,
        'aria-pressed': String(i === editor.frameIndex),
      });
      item.append(thumbnail(i));
      item.addEventListener('click', () => {
        player.stop();
        editor.selectFrame(i);
      });
      return item;
    });
    list.replaceChildren(...items);
    list.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const update = (): void => {
    color.style.background = swatchBackground(packedToHex(editor.primary));
    const title = player.playing ? 'Pausar' : 'Reproducir';
    play.innerHTML = ICONS[player.playing ? 'pause' : 'play'] ?? '';
    play.title = title;
    play.setAttribute('aria-label', title);
    label.textContent = `Fotograma ${editor.frameIndex + 1} / ${editor.project.frames.length}`;
  };

  editor.subscribe((kind) => {
    if (kind === 'history') thumbs.delete(editor.frame);
    if (kind === 'structure' || kind === 'project') {
      for (const frame of editor.project.frames) thumbs.delete(frame);
    }
    if (kind === 'structure' || kind === 'project' || kind === 'selection' || kind === 'history') renderList();
    if (kind !== 'pixels' && kind !== 'view' && kind !== 'status') update();
  });
  renderList();
  update();
}
