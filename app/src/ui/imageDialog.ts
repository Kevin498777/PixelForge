import {
  MAX_CANVAS_SIZE,
  MIN_CANVAS_SIZE,
  outlineIndices,
  PixelRecorder,
  resizeCanvas,
  scaleImage,
  type Anchor,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import { el } from './dom';

const ANCHORS: Anchor[] = [0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x) => ({ x, y }) as Anchor));
const ANCHOR_NAMES = [
  'arriba a la izquierda',
  'arriba',
  'arriba a la derecha',
  'izquierda',
  'centro',
  'derecha',
  'abajo a la izquierda',
  'abajo',
  'abajo a la derecha',
];
const SCALES: [number, string][] = [
  [2, 'x2'],
  [3, 'x3'],
  [4, 'x4'],
  [-2, '1/2'],
  [-3, '1/3'],
  [-4, '1/4'],
];

/** Adds a 1 px outline in the primary color around the active cel's drawing (or the selection). */
export function addOutline(editor: Editor, outside: boolean, diagonal: boolean): boolean {
  const cel = editor.editableCel();
  if (!cel) return false;
  const indices = outlineIndices(cel, { outside, diagonal }, editor.selection?.mask);
  if (indices.length === 0) {
    editor.notify('No hay dibujo al que agregarle contorno');
    return false;
  }
  const recorder = new PixelRecorder(cel);
  for (const index of indices) recorder.setIndex(index, editor.primary);
  editor.commit(recorder.commit('Contorno'));
  editor.emit('pixels');
  return true;
}

/** "Imagen" dialog: canvas size with anchor, integer scaling of the whole image, and outline. */
export function createImageDialog(editor: Editor): { open: () => void } {
  const size = (): HTMLInputElement =>
    el('input', { type: 'number', min: MIN_CANVAS_SIZE, max: MAX_CANVAS_SIZE, step: 1, required: true });
  const width = size();
  const height = size();
  let anchor = 4;
  const anchorButtons = ANCHORS.map((_, i) => {
    const button = el('button', {
      type: 'button',
      class: 'anchor-cell',
      'aria-label': `Anclar ${ANCHOR_NAMES[i] ?? ''}`,
      title: `Anclar ${ANCHOR_NAMES[i] ?? ''}`,
    });
    button.addEventListener('click', () => {
      anchor = i;
      paintAnchors();
    });
    return button;
  });
  const paintAnchors = (): void =>
    anchorButtons.forEach((b, i) => {
      b.classList.toggle('active', i === anchor);
      b.setAttribute('aria-pressed', String(i === anchor));
    });
  const resize = el('button', { type: 'button', class: 'text-button primary' }, 'Cambiar tamaño');

  const scale = el('select', { 'aria-label': 'Factor de escala' });
  for (const [value, text] of SCALES) scale.append(el('option', { value }, text));
  const scaleButton = el('button', { type: 'button', class: 'text-button primary' }, 'Escalar');

  const where = el('select', { 'aria-label': 'Dónde va el contorno' });
  where.append(el('option', { value: 'outside' }, 'Por fuera'), el('option', { value: 'inside' }, 'Por dentro'));
  const diagonal = el('input', { type: 'checkbox' });
  const outline = el('button', { type: 'button', class: 'text-button primary' }, 'Agregar contorno');

  const close = el('button', { type: 'button', class: 'text-button' }, 'Cerrar');
  const dialog = el(
    'dialog',
    { class: 'dialog', 'aria-label': 'Imagen' },
    el('h2', {}, 'Tamaño del lienzo'),
    el(
      'div',
      { class: 'field-row' },
      el('label', { class: 'field' }, 'Ancho', width),
      el('label', { class: 'field' }, 'Alto', height),
      el('div', { class: 'field' }, 'Ancla', el('div', { class: 'anchor-grid' }, ...anchorButtons)),
    ),
    el(
      'p',
      { class: 'hint' },
      'No escala: agrega espacio o recorta desde el ancla. Afecta a todas las capas y frames.',
    ),
    el('div', { class: 'dialog-actions' }, resize),
    el('h2', {}, 'Escalar imagen'),
    el('div', { class: 'option-row' }, scale, scaleButton),
    el('p', { class: 'hint' }, 'Vecino más cercano: los píxeles se repiten o se toman uno de cada N.'),
    el('h2', {}, 'Contorno'),
    el(
      'div',
      { class: 'option-row' },
      where,
      el('label', { class: 'check-inline' }, diagonal, ' Esquinas (8 direcciones)'),
    ),
    el('p', { class: 'hint' }, 'Borde de 1 px con el color primario en la capa activa, o solo en la selección.'),
    el('div', { class: 'dialog-actions' }, close, outline),
  );
  document.body.append(dialog);

  // Size changes can refuse (out of range, not divisible): the reason goes to the status bar.
  const attempt = (action: () => void): void => {
    try {
      action();
      dialog.close();
    } catch (error) {
      editor.notify(error instanceof Error ? error.message : String(error));
    }
  };
  resize.addEventListener('click', () => {
    if (!width.reportValidity() || !height.reportValidity()) return;
    attempt(() =>
      editor.run(
        resizeCanvas(editor.project, Number(width.value), Number(height.value), ANCHORS[anchor] ?? { x: 0.5, y: 0.5 }),
      ),
    );
  });
  scaleButton.addEventListener('click', () =>
    attempt(() => editor.run(scaleImage(editor.project, Number(scale.value)))),
  );
  outline.addEventListener('click', () => {
    if (addOutline(editor, where.value === 'outside', diagonal.checked)) dialog.close();
  });
  close.addEventListener('click', () => dialog.close());

  return {
    open() {
      width.value = String(editor.project.width);
      height.value = String(editor.project.height);
      paintAnchors();
      dialog.showModal();
    },
  };
}
