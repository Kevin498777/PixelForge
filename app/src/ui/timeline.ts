import {
  addFrame,
  addTag,
  compositeFrame,
  duplicateFrame,
  isCelEmpty,
  moveFrame,
  removeFrame,
  removeTag,
  setFrameDuration,
  setProjectFps,
  updateTag,
  type Frame,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import type { Player } from '../playback/player';
import { drawThumbnail } from '../render/thumbnail';
import { el, iconButton } from './dom';
import { enableDragReorder } from './dragReorder';
import { ICONS } from './icons';

const THUMB_SIZE = 36;

function attempt(editor: Editor, action: () => void): void {
  try {
    action();
  } catch (error) {
    editor.notify(error instanceof Error ? error.message : String(error));
  }
}

function numberInput(label: string, min: number, max: number, step = 1): HTMLInputElement {
  return el('input', { type: 'number', class: 'small-number', min, max, step, 'aria-label': label, title: label });
}

/**
 * Bottom timeline: playback and onion skin controls, frame and tag actions,
 * and the exposure sheet (layers in rows, frames in columns).
 */
export function mountTimeline(container: HTMLElement, editor: Editor, player: Player, togglePreview: () => void): void {
  const project = (): typeof editor.project => editor.project;

  // --- Playback ---------------------------------------------------------------
  const play = iconButton('Reproducir', 'Enter', ICONS['play'] ?? '', () => player.toggle());
  const rangeSelect = el('select', { 'aria-label': 'Qué reproducir', title: 'Qué reproducir' });
  rangeSelect.addEventListener('change', () => {
    player.stop();
    player.tagIndex = rangeSelect.value === '' ? null : Number(rangeSelect.value);
    updateControls();
  });
  const loop = iconButton('Repetir en bucle', null, ICONS['loop'] ?? '', () => {
    player.loop = !player.loop;
    updateControls();
  });
  const pingpong = iconButton('Ida y vuelta (ping-pong)', null, ICONS['pingpong'] ?? '', () => {
    const tag = player.tagIndex === null ? undefined : project().tags[player.tagIndex];
    if (tag && player.tagIndex !== null) {
      editor.run(
        updateTag(project(), player.tagIndex, { direction: tag.direction === 'pingpong' ? 'forward' : 'pingpong' }),
      );
    } else {
      player.direction = player.direction === 'pingpong' ? 'forward' : 'pingpong';
    }
    player.stop();
    updateControls();
  });
  const fps = numberInput('FPS (cambia la duración de todos los frames)', 1, 60);
  fps.addEventListener('change', () => attempt(editor, () => editor.run(setProjectFps(project(), Number(fps.value)))));

  // --- Frames -----------------------------------------------------------------
  const addFrameButton = iconButton('Nuevo frame', null, ICONS['plus'] ?? '', () => {
    editor.run(addFrame(project(), editor.frameIndex + 1).command);
    editor.selectFrame(editor.frameIndex + 1);
  });
  const duplicateFrameButton = iconButton('Duplicar frame', null, ICONS['copy'] ?? '', () => {
    editor.run(duplicateFrame(project(), editor.frameIndex).command);
    editor.selectFrame(editor.frameIndex + 1);
  });
  const removeFrameButton = iconButton('Borrar frame', null, ICONS['trash'] ?? '', () =>
    attempt(editor, () => editor.run(removeFrame(project(), editor.frameIndex))),
  );
  const moveLeft = iconButton('Mover frame a la izquierda', null, ICONS['left'] ?? '', () => {
    if (editor.frameIndex === 0) return;
    editor.run(moveFrame(project(), editor.frameIndex, editor.frameIndex - 1));
    editor.selectFrame(editor.frameIndex - 1);
  });
  const moveRight = iconButton('Mover frame a la derecha', null, ICONS['right'] ?? '', () => {
    if (editor.frameIndex >= project().frames.length - 1) return;
    editor.run(moveFrame(project(), editor.frameIndex, editor.frameIndex + 1));
    editor.selectFrame(editor.frameIndex + 1);
  });
  const duration = numberInput('Duración del frame (ms)', 1, 60000);
  duration.addEventListener('change', () =>
    attempt(editor, () => editor.run(setFrameDuration(project(), editor.frameIndex, Number(duration.value)))),
  );

  // --- Tags -------------------------------------------------------------------
  const addTagButton = iconButton('Nuevo tag con los frames elegidos (Mayús+clic)', null, ICONS['tag'] ?? '', () => {
    const range = editor.frameRange ?? { from: editor.frameIndex, to: editor.frameIndex };
    const name = prompt('Nombre del tag', `tag ${project().tags.length + 1}`)?.trim();
    if (!name) return;
    attempt(editor, () => {
      editor.run(addTag(project(), { name, from: range.from, to: range.to, direction: 'forward' }));
      player.tagIndex = project().tags.length - 1;
    });
  });
  const renameTag = el(
    'button',
    { type: 'button', class: 'text-button', title: 'Renombrar el tag elegido' },
    'Renombrar',
  );
  renameTag.addEventListener('click', () => {
    const index = player.tagIndex;
    const tag = index === null ? undefined : project().tags[index];
    if (!tag || index === null) return;
    const name = prompt('Nuevo nombre del tag', tag.name)?.trim();
    if (name) attempt(editor, () => editor.run(updateTag(project(), index, { name })));
  });
  const deleteTag = iconButton('Borrar el tag elegido', null, ICONS['trash'] ?? '', () => {
    const index = player.tagIndex;
    if (index === null) return;
    player.tagIndex = null;
    editor.run(removeTag(project(), index));
  });

  // --- Onion skin and preview ---------------------------------------------------
  const onion = iconButton('Onion skin', null, ICONS['onion'] ?? '', () =>
    editor.setOnion({ enabled: !editor.onion.enabled }),
  );
  const onionBefore = numberInput('Frames anteriores (rojo)', 0, 5);
  const onionAfter = numberInput('Frames siguientes (azul)', 0, 5);
  const onionOpacity = el('input', {
    type: 'range',
    min: 5,
    max: 90,
    step: 5,
    'aria-label': 'Opacidad del onion skin',
    title: 'Opacidad del onion skin',
  });
  onionBefore.addEventListener('change', () =>
    editor.setOnion({ before: Math.max(0, Math.min(5, Number(onionBefore.value))) }),
  );
  onionAfter.addEventListener('change', () =>
    editor.setOnion({ after: Math.max(0, Math.min(5, Number(onionAfter.value))) }),
  );
  onionOpacity.addEventListener('input', () => editor.setOnion({ opacity: Number(onionOpacity.value) / 100 }));
  const preview = iconButton('Vista previa', null, ICONS['preview'] ?? '', togglePreview);

  const group = (label: string, ...children: Node[]): HTMLElement =>
    el('div', { class: 'tl-group', role: 'group', 'aria-label': label }, ...children);

  const toolbar = el(
    'div',
    { class: 'tl-toolbar' },
    group('Reproducción', play, rangeSelect, loop, pingpong, el('label', { class: 'tl-label' }, 'FPS ', fps)),
    group(
      'Frames',
      addFrameButton,
      duplicateFrameButton,
      removeFrameButton,
      moveLeft,
      moveRight,
      el('label', { class: 'tl-label' }, 'ms ', duration),
    ),
    group('Tags', addTagButton, renameTag, deleteTag),
    group(
      'Onion skin',
      onion,
      el('label', { class: 'tl-label' }, 'Antes ', onionBefore),
      el('label', { class: 'tl-label' }, 'Después ', onionAfter),
      onionOpacity,
      preview,
    ),
  );
  const sheet = el('div', { class: 'tl-sheet' });
  container.append(toolbar, sheet);

  // --- Exposure sheet -----------------------------------------------------------
  // Thumbnails are cached per frame object; edits invalidate them.
  const thumbs = new WeakMap<Frame, HTMLCanvasElement>();
  const thumbnail = (index: number): HTMLCanvasElement => {
    const frame = project().frames[index] as Frame;
    let canvas = thumbs.get(frame);
    if (!canvas) {
      canvas = el('canvas', { width: THUMB_SIZE, height: THUMB_SIZE, class: 'thumb' });
      drawThumbnail(canvas, compositeFrame(project(), index));
      thumbs.set(frame, canvas);
    }
    return canvas;
  };

  const renderSheet = (): void => {
    const { frames, layers, tags } = project();
    sheet.style.gridTemplateColumns = `var(--tl-label-width) repeat(${frames.length}, ${THUMB_SIZE + 10}px)`;
    const cells: HTMLElement[] = [];
    const inRange = (i: number): boolean =>
      !!editor.frameRange && i >= editor.frameRange.from && i <= editor.frameRange.to;

    // Tags row.
    cells.push(el('div', { class: 'tl-corner' }, 'Tags'));
    const tagRow = el('div', { class: 'tl-tags', style: `grid-column: 2 / span ${frames.length}` });
    tagRow.style.gridTemplateColumns = `repeat(${frames.length}, ${THUMB_SIZE + 10}px)`;
    tags.forEach((tag, i) => {
      const bar = el(
        'button',
        {
          type: 'button',
          class: `tl-tag${player.tagIndex === i ? ' active' : ''}`,
          style: `grid-column: ${tag.from + 1} / ${tag.to + 2}`,
          title: `${tag.name}: frames ${tag.from + 1}-${tag.to + 1}, ${tag.direction === 'pingpong' ? 'ida y vuelta' : 'adelante'}`,
        },
        tag.name,
      );
      bar.addEventListener('click', () => {
        player.stop();
        player.tagIndex = player.tagIndex === i ? null : i;
        renderSheet();
        updateControls();
      });
      tagRow.append(bar);
    });
    cells.push(tagRow);

    // Frame headers: thumbnail, number, drag to reorder.
    cells.push(el('div', { class: 'tl-corner' }, 'Frames'));
    const headers: HTMLElement[] = frames.map((frame, i) => {
      const header = el(
        'button',
        {
          type: 'button',
          class: `tl-frame${i === editor.frameIndex ? ' active' : ''}${inRange(i) ? ' in-range' : ''}`,
          title: `Frame ${i + 1} (${frame.duration} ms). Mayús+clic elige un rango. Arrastra para mover.`,
        },
        thumbnail(i),
        el('span', { class: 'tl-frame-number' }, String(i + 1)),
      );
      header.addEventListener('click', (event) => {
        player.stop();
        editor.selectFrame(i, event.shiftKey);
      });
      return header;
    });
    headers.forEach((header, i) =>
      enableDragReorder({
        handle: header,
        items: () => headers,
        index: i,
        axis: 'x',
        onDrop: (from, to) => {
          editor.run(moveFrame(project(), from, to));
          editor.selectFrame(to);
        },
      }),
    );
    cells.push(...headers);

    // One row per layer, top layer first.
    for (const layer of [...layers].reverse()) {
      const label = el(
        'button',
        { type: 'button', class: `tl-layer${layer.id === editor.activeLayerId ? ' active' : ''}` },
        layer.name,
      );
      label.addEventListener('click', () => editor.selectLayer(layer.id));
      cells.push(label);
      frames.forEach((frame, i) => {
        const cel = frame.cels[layer.id];
        const filled = !!cel && !isCelEmpty(cel);
        const active = i === editor.frameIndex && layer.id === editor.activeLayerId;
        const cell = el('button', {
          type: 'button',
          class: `tl-cel${filled ? ' filled' : ''}${active ? ' active' : ''}${i === editor.frameIndex ? ' current' : ''}`,
          'aria-label': `${layer.name}, frame ${i + 1}${filled ? '' : ' (vacía)'}`,
        });
        cell.addEventListener('click', (event) => {
          player.stop();
          editor.selectLayer(layer.id);
          editor.selectFrame(i, event.shiftKey);
        });
        cells.push(cell);
      });
    }
    sheet.replaceChildren(...cells);
    sheet.querySelector('.tl-frame.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const updateControls = (): void => {
    const { tags, frames } = project();
    const options = [el('option', { value: '' }, 'Todo')];
    tags.forEach((tag, i) => options.push(el('option', { value: String(i) }, tag.name)));
    rangeSelect.replaceChildren(...options);
    if (player.tagIndex !== null && !tags[player.tagIndex]) player.tagIndex = null;
    rangeSelect.value = player.tagIndex === null ? '' : String(player.tagIndex);

    play.innerHTML = ICONS[player.playing ? 'pause' : 'play'] ?? '';
    play.title = player.playing ? 'Pausar (Enter)' : 'Reproducir (Enter)';
    play.setAttribute('aria-label', play.title);
    loop.classList.toggle('active', player.loop);
    const tag = player.tagIndex === null ? undefined : tags[player.tagIndex];
    pingpong.classList.toggle('active', (tag?.direction ?? player.direction) === 'pingpong');
    if (document.activeElement !== fps) fps.value = String(project().fps);
    if (document.activeElement !== duration) duration.value = String(editor.frame.duration);
    removeFrameButton.disabled = frames.length <= 1;
    moveLeft.disabled = editor.frameIndex === 0;
    moveRight.disabled = editor.frameIndex >= frames.length - 1;
    renameTag.disabled = !tag;
    deleteTag.disabled = !tag;
    onion.classList.toggle('active', editor.onion.enabled);
    onionBefore.value = String(editor.onion.before);
    onionAfter.value = String(editor.onion.after);
    onionOpacity.value = String(Math.round(editor.onion.opacity * 100));
  };

  editor.subscribe((kind) => {
    // A stroke changes the current frame; undo, redo and structure edits may change any frame.
    if (kind === 'history') thumbs.delete(editor.frame);
    if (kind === 'structure' || kind === 'project') {
      for (const frame of project().frames) thumbs.delete(frame);
    }
    if (kind === 'structure' || kind === 'project' || kind === 'selection' || kind === 'history') renderSheet();
    if (kind !== 'pixels' && kind !== 'view' && kind !== 'status') updateControls();
  });
  renderSheet();
  updateControls();
}
