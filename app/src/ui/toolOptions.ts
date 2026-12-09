import { MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from '@pixelforge/core';
import type { Editor, ToolId } from '../editor';
import { el } from './dom';

const USES_SIZE: ToolId[] = ['pencil', 'eraser', 'line', 'rect', 'ellipse'];
const USES_FILLED: ToolId[] = ['rect', 'ellipse'];
const USES_FILL_OPTIONS: ToolId[] = ['fill'];

/** Options of the current tool; rows that do not apply are hidden. */
export function mountToolOptions(container: HTMLElement, editor: Editor): void {
  const size = el('input', { type: 'range', min: MIN_BRUSH_SIZE, max: MAX_BRUSH_SIZE, step: 1 });
  const sizeValue = el('output');
  const filled = el('input', { type: 'checkbox' });
  const tolerance = el('input', { type: 'range', min: 0, max: 255, step: 1 });
  const toleranceValue = el('output');
  const contiguous = el('input', { type: 'checkbox' });

  size.addEventListener('input', () => editor.setOptions({ size: Number(size.value) }));
  filled.addEventListener('change', () => editor.setOptions({ filled: filled.checked }));
  tolerance.addEventListener('input', () => editor.setOptions({ tolerance: Number(tolerance.value) }));
  contiguous.addEventListener('change', () => editor.setOptions({ contiguous: contiguous.checked }));

  const sizeRow = el('label', { class: 'option-row', title: 'Tamaño ([ y ])' }, 'Tamaño ', size, sizeValue);
  const filledRow = el('label', { class: 'option-row check' }, filled, ' Relleno');
  const toleranceRow = el('label', { class: 'option-row' }, 'Tolerancia ', tolerance, toleranceValue);
  const contiguousRow = el('label', { class: 'option-row check' }, contiguous, ' Solo área conectada');
  const empty = el('p', { class: 'hint' }, 'Esta herramienta no tiene opciones.');

  container.append(el('h2', {}, 'Opciones'), sizeRow, filledRow, toleranceRow, contiguousRow, empty);

  const update = (): void => {
    const { options, tool } = editor;
    size.value = String(options.size);
    sizeValue.textContent = `${options.size} px`;
    filled.checked = options.filled;
    tolerance.value = String(options.tolerance);
    toleranceValue.textContent = String(options.tolerance);
    contiguous.checked = options.contiguous;
    sizeRow.hidden = !USES_SIZE.includes(tool);
    filledRow.hidden = !USES_FILLED.includes(tool);
    toleranceRow.hidden = !USES_FILL_OPTIONS.includes(tool);
    contiguousRow.hidden = !USES_FILL_OPTIONS.includes(tool);
    empty.hidden = !(sizeRow.hidden && filledRow.hidden && toleranceRow.hidden);
  };
  editor.subscribe((kind) => {
    if (kind === 'tool') update();
  });
  update();
}
