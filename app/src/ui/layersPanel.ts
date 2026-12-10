import {
  addLayer,
  BLEND_MODES,
  duplicateLayer,
  moveLayer,
  removeLayer,
  setLayerProps,
  type BlendMode,
  type Layer,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import { el, iconButton } from './dom';
import { enableDragReorder } from './dragReorder';
import { ICONS } from './icons';

const BLEND_LABELS: Record<BlendMode, string> = {
  normal: 'Normal',
  multiply: 'Multiplicar',
  screen: 'Pantalla',
  overlay: 'Superponer',
  lighten: 'Aclarar',
  darken: 'Oscurecer',
  add: 'Suma',
  difference: 'Diferencia',
};

/** Runs an operation that may refuse (e.g. deleting the last layer) and shows why. */
function attempt(editor: Editor, action: () => void): void {
  try {
    action();
  } catch (error) {
    editor.notify(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Layers panel. Shows the top layer first (as it is seen), while
 * project.layers keeps bottom-to-top order.
 */
export function mountLayersPanel(container: HTMLElement, editor: Editor): void {
  const project = (): typeof editor.project => editor.project;
  const activeIndex = (): number => project().layers.findIndex((l) => l.id === editor.activeLayerId);

  const add = iconButton('Nueva capa', null, ICONS['plus'] ?? '', () => {
    const { command, layer } = addLayer(project(), activeIndex() + 1);
    editor.run(command);
    editor.selectLayer(layer.id);
  });
  const duplicate = iconButton('Duplicar capa', null, ICONS['copy'] ?? '', () => {
    const { command, layer } = duplicateLayer(project(), editor.activeLayerId);
    editor.run(command);
    editor.selectLayer(layer.id);
  });
  const remove = iconButton('Borrar capa', null, ICONS['trash'] ?? '', () =>
    attempt(editor, () => editor.run(removeLayer(project(), editor.activeLayerId))),
  );
  const up = iconButton('Subir capa', null, ICONS['up'] ?? '', () => {
    const i = activeIndex();
    if (i < project().layers.length - 1) editor.run(moveLayer(project(), i, i + 1));
  });
  const down = iconButton('Bajar capa', null, ICONS['down'] ?? '', () => {
    const i = activeIndex();
    if (i > 0) editor.run(moveLayer(project(), i, i - 1));
  });

  const list = el('ul', { class: 'layer-list', 'aria-label': 'Capas' });
  const opacity = el('input', { type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Opacidad de la capa' });
  const opacityValue = el('output');
  // Live preview while dragging the slider; a single history step when released.
  let opacityStart: number | null = null;
  opacity.addEventListener('input', () => {
    const layer = editor.layer;
    opacityStart ??= layer.opacity;
    layer.opacity = Number(opacity.value) / 100;
    opacityValue.textContent = `${opacity.value}%`;
    editor.emit('selection');
  });
  opacity.addEventListener('change', () => {
    const layer = editor.layer;
    const target = Number(opacity.value) / 100;
    if (opacityStart !== null) layer.opacity = opacityStart;
    opacityStart = null;
    editor.run(setLayerProps(project(), layer.id, { opacity: target }));
  });

  const blend = el('select', { 'aria-label': 'Modo de fusión de la capa' });
  for (const mode of BLEND_MODES) blend.append(el('option', { value: mode }, BLEND_LABELS[mode]));
  blend.addEventListener('change', () =>
    editor.run(setLayerProps(project(), editor.activeLayerId, { blendMode: blend.value as BlendMode })),
  );

  container.append(
    el('h2', {}, 'Capas'),
    el('div', { class: 'button-row' }, add, duplicate, remove, up, down),
    list,
    el('label', { class: 'option-row' }, 'Opacidad ', opacity, opacityValue),
    el('label', { class: 'option-row' }, 'Fusión ', blend),
  );

  const startRename = (layer: Layer, label: HTMLElement): void => {
    const input = el('input', { type: 'text', class: 'rename-input', value: layer.name, maxlength: 60 });
    label.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (save: boolean): void => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (save && name) editor.run(setLayerProps(project(), layer.id, { name }));
      update();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  };

  const update = (): void => {
    const layers = [...project().layers].reverse();
    const items = layers.map((layer, visualIndex) => {
      const active = layer.id === editor.activeLayerId;
      const grip = el('span', { class: 'grip', title: 'Arrastrar para reordenar', 'aria-hidden': 'true' });
      grip.innerHTML = ICONS['grip'] ?? '';
      const eye = iconButton(
        layer.visible ? 'Ocultar capa' : 'Mostrar capa',
        null,
        ICONS[layer.visible ? 'eye' : 'eyeOff'] ?? '',
        () => editor.run(setLayerProps(project(), layer.id, { visible: !layer.visible })),
      );
      const lock = iconButton(
        layer.locked ? 'Desbloquear capa' : 'Bloquear capa',
        null,
        ICONS[layer.locked ? 'lock' : 'unlock'] ?? '',
        () => editor.run(setLayerProps(project(), layer.id, { locked: !layer.locked })),
      );
      lock.classList.toggle('active', layer.locked);
      const name = el('span', { class: 'layer-name', title: 'Doble clic para renombrar' }, layer.name);
      name.addEventListener('dblclick', () => startRename(layer, name));
      const item = el(
        'li',
        { class: `layer-item${active ? ' active' : ''}${layer.visible ? '' : ' hidden-layer'}` },
        grip,
        eye,
        lock,
        name,
        ...(layer.blendMode === 'normal'
          ? []
          : [el('span', { class: 'blend-tag', title: 'Modo de fusión' }, BLEND_LABELS[layer.blendMode])]),
      );
      item.setAttribute('aria-selected', String(active));
      item.addEventListener('click', (event) => {
        if (event.target instanceof HTMLInputElement) return;
        editor.selectLayer(layer.id);
      });
      enableDragReorder({
        handle: grip,
        items: () => [...list.children] as HTMLElement[],
        index: visualIndex,
        axis: 'y',
        // Visual order is reversed: convert both ends to project.layers positions.
        onDrop: (from, to) => editor.run(moveLayer(project(), layers.length - 1 - from, layers.length - 1 - to)),
      });
      return item;
    });
    list.replaceChildren(...items);

    const layer = editor.layer;
    if (opacityStart === null) opacity.value = String(Math.round(layer.opacity * 100));
    opacityValue.textContent = `${Math.round(layer.opacity * 100)}%`;
    blend.value = layer.blendMode;
    remove.disabled = project().layers.length <= 1;
    const i = activeIndex();
    up.disabled = i >= project().layers.length - 1;
    down.disabled = i <= 0;
  };

  editor.subscribe((kind) => {
    if (kind === 'structure' || kind === 'selection' || kind === 'project') update();
  });
  update();
}
