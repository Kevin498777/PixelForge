import { createCel, renderText, writePacked } from '@pixelforge/core';
import type { Editor } from '../editor';
import { el } from './dom';

const MAX_TEXT = 500;

/** Asks for the text of the text tool and places it as floating pixels in the primary color. */
export function createTextDialog(editor: Editor): { open: (x: number, y: number) => void } {
  const text = el('textarea', { rows: 3, maxlength: MAX_TEXT, required: true, 'aria-label': 'Texto' });
  const scale = el('select', { 'aria-label': 'Tamaño del texto' });
  for (const n of [1, 2, 3, 4]) scale.append(el('option', { value: n }, `x${n} (${n * 11} px de alto)`));
  const cancel = el('button', { type: 'button', class: 'text-button' }, 'Cancelar');
  const place = el('button', { type: 'submit', class: 'text-button primary' }, 'Colocar');
  const form = el(
    'form',
    { method: 'dialog' },
    el('h2', {}, 'Texto'),
    el('label', { class: 'field' }, 'Texto', text),
    el('label', { class: 'field' }, 'Tamaño', scale),
    el(
      'p',
      { class: 'hint' },
      'Fuente pixel PixelForge 5x7, con acentos, ñ, ¿ y ¡. Se coloca con el color primario; arrástralo y suéltalo con Esc.',
    ),
    el('div', { class: 'dialog-actions' }, cancel, place),
  );
  const dialog = el('dialog', { class: 'dialog', 'aria-label': 'Texto' }, form);
  document.body.append(dialog);

  let at = { x: 0, y: 0 };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = text.value.replace(/\r/g, '');
    dialog.close();
    if (!value.trim()) return;
    const size = Number(scale.value);
    editor.setOptions({ textScale: size });
    const bitmap = renderText(value, size);
    const image = createCel(bitmap.width, bitmap.height);
    bitmap.mask.forEach((on, i) => {
      if (on) writePacked(image, i, editor.primary);
    });
    editor.startFloating({ image, mask: bitmap.mask, x: at.x, y: at.y }, 'Texto');
  });
  cancel.addEventListener('click', () => dialog.close());

  return {
    open(x, y) {
      at = { x, y };
      scale.value = String(editor.options.textScale);
      dialog.showModal();
      text.focus();
      text.select();
    },
  };
}
