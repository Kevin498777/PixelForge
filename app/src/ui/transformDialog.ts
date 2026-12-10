import { selectAll, transformFloating, type FloatingImage, type ResampleAlgorithm } from '@pixelforge/core';
import type { Editor } from '../editor';
import { el } from './dom';

const MIN_SCALE = 10;
const MAX_SCALE = 800;

/**
 * Free rotation and scaling of the selection (or the whole layer) with a live
 * preview on the canvas. "Aplicar" drops the result as one undo step;
 * "Cancelar" puts everything back as it was.
 */
export function createTransformDialog(editor: Editor): { open: () => void } {
  const angle = el('input', { type: 'range', min: -180, max: 180, step: 1, value: 0, 'aria-label': 'Ángulo' });
  const angleValue = el('input', { type: 'number', class: 'small-number', min: -180, max: 180, step: 1, value: 0 });
  const scaleX = el('input', { type: 'number', min: MIN_SCALE, max: MAX_SCALE, step: 5, value: 100 });
  const scaleY = el('input', { type: 'number', min: MIN_SCALE, max: MAX_SCALE, step: 5, value: 100 });
  const keepRatio = el('input', { type: 'checkbox', checked: true });
  const algorithm = el('select', { 'aria-label': 'Algoritmo' });
  algorithm.append(
    el('option', { value: 'rotsprite' }, 'RotSprite (líneas más limpias)'),
    el('option', { value: 'nearest' }, 'Vecino más cercano'),
  );
  const cancel = el('button', { type: 'button', class: 'text-button' }, 'Cancelar');
  const apply = el('button', { type: 'submit', class: 'text-button primary' }, 'Aplicar');
  const form = el(
    'form',
    { method: 'dialog' },
    el('h2', {}, 'Transformar'),
    el('label', { class: 'field' }, 'Ángulo (grados)', el('div', { class: 'option-row' }, angle, angleValue)),
    el(
      'div',
      { class: 'field-row' },
      el('label', { class: 'field' }, 'Ancho %', scaleX),
      el('label', { class: 'field' }, 'Alto %', scaleY),
    ),
    el('label', { class: 'option-row check' }, keepRatio, ' Mantener proporción'),
    el('label', { class: 'field' }, 'Algoritmo', algorithm),
    el('p', { class: 'hint' }, 'Sin selección se transforma toda la capa. No se crean colores nuevos.'),
    el('div', { class: 'dialog-actions' }, cancel, apply),
  );
  const dialog = el('dialog', { class: 'dialog dialog-side', 'aria-label': 'Transformar' }, form);
  document.body.append(dialog);

  let origin: FloatingImage | null = null;
  let previousSelection: typeof editor.selection = null;
  let wholeLayer = false;

  const percent = (input: HTMLInputElement): number =>
    Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(input.value) || 100)) / 100;

  const preview = (): void => {
    if (!origin) return;
    editor.updateFloating(
      transformFloating(origin, {
        angle: Number(angleValue.value) || 0,
        scaleX: percent(scaleX),
        scaleY: percent(scaleY),
        algorithm: algorithm.value as ResampleAlgorithm,
      }),
    );
  };

  angle.addEventListener('input', () => {
    angleValue.value = angle.value;
    preview();
  });
  angleValue.addEventListener('input', () => {
    angle.value = angleValue.value;
    preview();
  });
  scaleX.addEventListener('input', () => {
    if (keepRatio.checked) scaleY.value = scaleX.value;
    preview();
  });
  scaleY.addEventListener('input', () => {
    if (keepRatio.checked) scaleX.value = scaleY.value;
    preview();
  });
  algorithm.addEventListener('change', preview);

  const close = (applyIt: boolean): void => {
    if (!origin) return;
    if (!applyIt) editor.updateFloating(origin);
    editor.dropFloating();
    // Cancelled, or the whole layer was transformed: the selection goes back to what it was.
    if (!applyIt || wholeLayer) editor.setSelection(previousSelection);
    origin = null;
    if (dialog.open) dialog.close();
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    close(true);
  });
  cancel.addEventListener('click', () => close(false));
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close(false);
  });

  return {
    open() {
      previousSelection = editor.selection;
      wholeLayer = !editor.floating && !editor.selection;
      if (wholeLayer) editor.setSelection(selectAll(editor.project.width, editor.project.height));
      if (!editor.liftSelection('Transformar') || !editor.floating) {
        if (wholeLayer) editor.setSelection(previousSelection);
        editor.notify('No hay píxeles que transformar');
        return;
      }
      origin = editor.floating.image;
      angle.value = angleValue.value = '0';
      scaleX.value = scaleY.value = '100';
      dialog.showModal();
    },
  };
}
