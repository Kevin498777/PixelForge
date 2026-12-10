import {
  MAX_BRUSH_SIZE,
  MIN_BRUSH_SIZE,
  type DitherPattern,
  type GradientKind,
  type SymmetryMode,
} from '@pixelforge/core';
import type { Editor, ToolId } from '../editor';
import {
  copySelection,
  cutSelection,
  deleteSelection,
  brushFromSelection,
  paste,
  selectAllPixels,
  transformSelection,
} from '../selectionActions';
import { deleteBrush, loadBrushes, type SavedBrush } from '../platform/brushStore';
import { el, iconButton } from './dom';
import { ICONS } from './icons';

const USES_SIZE: ToolId[] = ['pencil', 'eraser', 'line', 'rect', 'ellipse', 'shade'];
const USES_FILLED: ToolId[] = ['rect', 'ellipse'];
const USES_FILL_OPTIONS: ToolId[] = ['fill', 'wand'];
const USES_BRUSH: ToolId[] = ['pencil', 'eraser', 'line'];
const USES_PIXEL_PERFECT: ToolId[] = ['pencil'];
const USES_DITHER: ToolId[] = ['pencil', 'eraser', 'line', 'rect', 'ellipse', 'fill', 'gradient'];
const USES_MASKS: ToolId[] = ['pencil', 'line', 'rect', 'ellipse', 'fill', 'gradient'];
const USES_SYMMETRY: ToolId[] = ['pencil', 'eraser', 'line', 'rect', 'ellipse', 'shade'];
const USES_SELECTION: ToolId[] = ['select', 'lasso', 'wand', 'move'];
const HINTS: Partial<Record<ToolId, string>> = {
  gradient:
    'Arrastra desde donde empieza el color primario hasta donde termina el secundario (clic derecho: al revés). Con trama, mezcla los dos colores sin crear otros.',
  shade:
    'Clic izquierdo aclara, clic derecho oscurece: cada píxel pasa al color vecino de su rampa en la paleta. Los colores fuera de la paleta no cambian.',
  lasso: 'Polígono: clic en cada esquina y clic otra vez en la primera para cerrar. Esc cancela.',
};

function check(label: string, title?: string): { row: HTMLLabelElement; input: HTMLInputElement } {
  const input = el('input', { type: 'checkbox' });
  const row = el('label', { class: 'option-row check', ...(title ? { title } : {}) }, input, ` ${label}`);
  return { row, input };
}

function select<T extends string>(
  label: string,
  options: [T, string][],
): { row: HTMLLabelElement; input: HTMLSelectElement } {
  const input = el('select', { 'aria-label': label });
  for (const [value, text] of options) input.append(el('option', { value }, text));
  return { row: el('label', { class: 'option-row' }, `${label} `, input), input };
}

/** Options of the current tool; rows that do not apply are hidden. */
export function mountToolOptions(container: HTMLElement, editor: Editor, openTransform: () => void): void {
  const size = el('input', { type: 'range', min: MIN_BRUSH_SIZE, max: MAX_BRUSH_SIZE, step: 1 });
  const sizeValue = el('output');
  const tolerance = el('input', { type: 'range', min: 0, max: 255, step: 1 });
  const toleranceValue = el('output');
  const filled = check('Relleno');
  const contiguous = check('Solo área conectada');
  const pixelPerfect = check('Pixel perfect', 'Quita las esquinas en L al dibujar curvas (tamaño 1)');
  const pressure = check(
    'Presión del lápiz óptico',
    'Con lápiz óptico, la presión cambia el tamaño de 1 px al tamaño elegido',
  );
  const dither = select<DitherPattern>('Trama', [
    ['none', 'Sin trama'],
    ['checker', 'Tablero'],
    ['bayer2', 'Bayer 2x2'],
    ['bayer4', 'Bayer 4x4'],
  ]);
  const density = el('input', { type: 'range', min: 6, max: 94, step: 6, 'aria-label': 'Densidad de la trama' });
  const densityValue = el('output');
  const alphaLock = check(
    'Bloquear alfa',
    'Solo cambia el color de los píxeles que ya existen, conservando su transparencia',
  );
  const onlyExisting = check('Solo sobre píxeles existentes', 'No pinta sobre lo transparente');
  const symmetry = select<SymmetryMode>('Simetría', [
    ['none', 'Sin simetría'],
    ['x', 'Izquierda-derecha'],
    ['y', 'Arriba-abajo'],
    ['both', 'Ambas'],
  ]);
  const axisX = el('input', { type: 'number', class: 'small-number', step: 0.5, 'aria-label': 'Eje vertical (x)' });
  const axisY = el('input', { type: 'number', class: 'small-number', step: 0.5, 'aria-label': 'Eje horizontal (y)' });
  const gradientKind = select<GradientKind>('Forma', [
    ['linear', 'Lineal'],
    ['radial', 'Radial'],
  ]);
  const lassoMode = select<'free' | 'polygon'>('Lazo', [
    ['free', 'A mano alzada'],
    ['polygon', 'Poligonal'],
  ]);
  const brushSelect = el('select', { 'aria-label': 'Pincel' });
  const removeBrush = iconButton('Borrar el pincel elegido', null, ICONS['trash'] ?? '', () => {
    const brush = editor.customBrush as SavedBrush | null;
    if (!brush) return;
    deleteBrush(brush.id);
    editor.customBrush = null;
    editor.setOptions({});
  });
  brushSelect.addEventListener('change', () => {
    editor.customBrush = loadBrushes().find((b) => b.id === brushSelect.value) ?? null;
    editor.setOptions({});
  });
  const brushRow = el('div', { class: 'option-row' }, el('label', {}, 'Pincel ', brushSelect), removeBrush);
  const centerAxes = el(
    'button',
    { type: 'button', class: 'text-button', title: 'Poner los ejes en el centro' },
    'Centrar',
  );

  size.addEventListener('input', () => editor.setOptions({ size: Number(size.value) }));
  tolerance.addEventListener('input', () => editor.setOptions({ tolerance: Number(tolerance.value) }));
  filled.input.addEventListener('change', () => editor.setOptions({ filled: filled.input.checked }));
  contiguous.input.addEventListener('change', () => editor.setOptions({ contiguous: contiguous.input.checked }));
  pixelPerfect.input.addEventListener('change', () => editor.setOptions({ pixelPerfect: pixelPerfect.input.checked }));
  pressure.input.addEventListener('change', () => editor.setOptions({ pressure: pressure.input.checked }));
  dither.input.addEventListener('change', () => editor.setOptions({ dither: dither.input.value as DitherPattern }));
  density.addEventListener('input', () => editor.setOptions({ ditherDensity: Number(density.value) / 100 }));
  alphaLock.input.addEventListener('change', () => editor.setOptions({ alphaLock: alphaLock.input.checked }));
  onlyExisting.input.addEventListener('change', () => editor.setOptions({ onlyExisting: onlyExisting.input.checked }));
  gradientKind.input.addEventListener('change', () =>
    editor.setOptions({ gradientKind: gradientKind.input.value as GradientKind }),
  );
  lassoMode.input.addEventListener('change', () =>
    editor.setOptions({ lassoMode: lassoMode.input.value as 'free' | 'polygon' }),
  );
  symmetry.input.addEventListener('change', () => editor.setSymmetry({ mode: symmetry.input.value as SymmetryMode }));
  // Axes are shown in pixel units: 16 is between pixels 15 and 16, 15.5 goes through pixel 15.
  const axisValue = (input: HTMLInputElement, max: number): number =>
    Math.max(0, Math.min(max * 2, Math.round(Number(input.value) * 2)));
  axisX.addEventListener('change', () => editor.setSymmetry({ axisX2: axisValue(axisX, editor.project.width) }));
  axisY.addEventListener('change', () => editor.setSymmetry({ axisY2: axisValue(axisY, editor.project.height) }));
  centerAxes.addEventListener('click', () =>
    editor.setSymmetry({ axisX2: editor.project.width, axisY2: editor.project.height }),
  );

  const sizeRow = el('label', { class: 'option-row', title: 'Tamaño ([ y ])' }, 'Tamaño ', size, sizeValue);
  const toleranceRow = el('label', { class: 'option-row' }, 'Tolerancia ', tolerance, toleranceValue);
  const densityRow = el('label', { class: 'option-row' }, 'Densidad ', density, densityValue);
  const axesRow = el('div', { class: 'option-row' }, 'Ejes ', axisX, axisY, centerAxes);
  const action = (label: string, shortcut: string | null, icon: string, run: () => void): HTMLButtonElement =>
    iconButton(label, shortcut, ICONS[icon] ?? label, run);
  const selectionRow = el(
    'div',
    { class: 'button-row' },
    action('Copiar', 'Ctrl+C', 'copy', () => copySelection(editor)),
    action('Cortar', 'Ctrl+X', 'cut', () => cutSelection(editor)),
    action('Pegar', 'Ctrl+V', 'paste', () => paste(editor)),
    action('Borrar selección', 'Supr', 'trash', () => deleteSelection(editor)),
    action('Voltear horizontal', null, 'flipX', () => transformSelection(editor, 'flip-x')),
    action('Voltear vertical', null, 'flipY', () => transformSelection(editor, 'flip-y')),
    action('Rotar 90° a la izquierda', null, 'rotateLeft', () => transformSelection(editor, 'rotate-ccw')),
    action('Rotar 90° a la derecha', null, 'rotateRight', () => transformSelection(editor, 'rotate-cw')),
    action('Rotar en cualquier ángulo y escalar', null, 'transform', openTransform),
    action('Crear pincel con la selección', null, 'brush', () => brushFromSelection(editor)),
    action('Seleccionar todo', 'Ctrl+A', 'selectAll', () => selectAllPixels(editor)),
    action('Quitar selección', 'Ctrl+D', 'close', () => editor.setSelection(null)),
  );
  const selectionHint = el(
    'p',
    { class: 'hint' },
    'Mayús suma, Alt resta. Arrastra dentro de la selección para moverla. Sin selección, voltear y rotar afectan a toda la capa.',
  );
  const toolHint = el('p', { class: 'hint' });
  const empty = el('p', { class: 'hint' }, 'Esta herramienta no tiene opciones.');

  container.append(
    el('h2', {}, 'Opciones'),
    brushRow,
    sizeRow,
    filled.row,
    gradientKind.row,
    lassoMode.row,
    toleranceRow,
    contiguous.row,
    pixelPerfect.row,
    pressure.row,
    dither.row,
    densityRow,
    alphaLock.row,
    onlyExisting.row,
    symmetry.row,
    axesRow,
    selectionRow,
    selectionHint,
    toolHint,
    empty,
  );

  const update = (): void => {
    const { options, tool, symmetry: sym } = editor;
    const brushes = loadBrushes();
    const current = (editor.customBrush as SavedBrush | null)?.id ?? '';
    brushSelect.replaceChildren(
      el('option', { value: '' }, 'Cuadrado (tamaño)'),
      ...brushes.map((b, i) => el('option', { value: b.id }, `Pincel ${i + 1} (${b.width}x${b.height})`)),
    );
    brushSelect.value = brushes.some((b) => b.id === current) ? current : '';
    removeBrush.disabled = !current;
    size.disabled = !!editor.customBrush && USES_BRUSH.includes(tool);
    size.value = String(options.size);
    sizeValue.textContent = `${options.size} px`;
    filled.input.checked = options.filled;
    tolerance.value = String(options.tolerance);
    toleranceValue.textContent = String(options.tolerance);
    contiguous.input.checked = options.contiguous;
    pixelPerfect.input.checked = options.pixelPerfect;
    pixelPerfect.input.disabled = options.size !== 1;
    pressure.input.checked = options.pressure;
    pressure.input.disabled = !!editor.customBrush;
    dither.input.value = options.dither;
    density.value = String(Math.round(options.ditherDensity * 100));
    densityValue.textContent = `${Math.round(options.ditherDensity * 100)}%`;
    alphaLock.input.checked = options.alphaLock;
    onlyExisting.input.checked = options.onlyExisting;
    gradientKind.input.value = options.gradientKind;
    lassoMode.input.value = options.lassoMode;
    symmetry.input.value = sym.mode;
    axisX.value = String(sym.axisX2 / 2);
    axisY.value = String(sym.axisY2 / 2);
    axisX.disabled = sym.mode === 'y';
    axisY.disabled = sym.mode === 'x';

    const rows: [HTMLElement, ToolId[]][] = [
      [sizeRow, USES_SIZE],
      [brushRow, USES_BRUSH],
      [filled.row, USES_FILLED],
      [gradientKind.row, ['gradient']],
      [lassoMode.row, ['lasso']],
      [toleranceRow, USES_FILL_OPTIONS],
      [contiguous.row, USES_FILL_OPTIONS],
      [pixelPerfect.row, USES_PIXEL_PERFECT],
      [pressure.row, USES_BRUSH],
      [dither.row, USES_DITHER],
      [alphaLock.row, USES_MASKS],
      [onlyExisting.row, USES_MASKS],
      [symmetry.row, USES_SYMMETRY],
      [axesRow, USES_SYMMETRY],
      [selectionRow, USES_SELECTION],
      [selectionHint, USES_SELECTION],
    ];
    for (const [row, tools] of rows) row.hidden = !tools.includes(tool);
    densityRow.hidden = dither.row.hidden || !options.dither.startsWith('bayer');
    if (sym.mode === 'none') axesRow.hidden = true;
    toolHint.textContent = HINTS[tool] ?? '';
    toolHint.hidden = !HINTS[tool];
    empty.hidden = rows.some(([row]) => !row.hidden);
  };
  editor.subscribe((kind) => {
    if (kind === 'tool' || kind === 'project') update();
  });
  update();
}
