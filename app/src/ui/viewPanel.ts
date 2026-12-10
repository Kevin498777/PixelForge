import type { Editor } from '../editor';
import { pickFile } from '../platform/files';
import { el } from './dom';

/** Largest reference image accepted, so a huge photo does not freeze the tab. */
const MAX_REFERENCE_BYTES = 20 * 1024 * 1024;

/**
 * View options that are not part of the drawing: tile mode and the reference
 * image (never saved nor exported).
 */
export function mountViewPanel(container: HTMLElement, editor: Editor, fit: () => void): void {
  const tile = el('input', { type: 'checkbox' });
  tile.addEventListener('change', () => {
    editor.tileMode = tile.checked;
    fit();
    editor.emit('view');
    editor.emit('tool');
  });

  const load = el('button', { type: 'button', class: 'text-button' }, 'Cargar referencia…');
  const remove = el('button', { type: 'button', class: 'text-button' }, 'Quitar');
  const show = el('input', { type: 'checkbox' });
  const above = el('input', { type: 'checkbox' });
  const opacity = el('input', { type: 'range', min: 5, max: 100, step: 5, 'aria-label': 'Opacidad de la referencia' });
  const opacityValue = el('output');
  const refName = el('p', { class: 'hint' });
  const refControls = el(
    'div',
    {},
    el('label', { class: 'option-row check' }, show, ' Mostrar'),
    el('label', { class: 'option-row check' }, above, ' Encima del dibujo'),
    el('label', { class: 'option-row' }, 'Opacidad ', opacity, opacityValue),
  );

  const changeReference = (changes: Partial<NonNullable<Editor['reference']>>): void => {
    if (!editor.reference) return;
    editor.reference = { ...editor.reference, ...changes };
    editor.emit('view');
  };
  show.addEventListener('change', () => changeReference({ visible: show.checked }));
  above.addEventListener('change', () => changeReference({ above: above.checked }));
  opacity.addEventListener('input', () => changeReference({ opacity: Number(opacity.value) / 100 }));
  remove.addEventListener('click', () => {
    editor.reference = null;
    editor.emit('view');
  });
  load.addEventListener('click', () => {
    void (async () => {
      const file = await pickFile('image/png,image/jpeg,image/gif,image/webp');
      if (!file) return;
      if (file.size > MAX_REFERENCE_BYTES) {
        editor.notify('La imagen de referencia es demasiado grande (máximo 20 MB)');
        return;
      }
      try {
        const image = await createImageBitmap(file);
        editor.reference = { image, name: file.name, opacity: 0.5, above: false, visible: true };
        editor.emit('view');
      } catch {
        editor.notify('No se pudo leer la imagen de referencia');
      }
    })();
  });

  container.append(
    el('h2', {}, 'Vista'),
    el(
      'label',
      { class: 'option-row check', title: 'Repite el lienzo 3x3 y pinta a través de los bordes' },
      tile,
      ' Modo mosaico (3x3)',
    ),
    el('div', { class: 'option-row' }, load, remove),
    refName,
    refControls,
  );

  const update = (): void => {
    tile.checked = editor.tileMode;
    const ref = editor.reference;
    remove.hidden = !ref;
    refControls.hidden = !ref;
    refName.textContent = ref ? `Referencia: ${ref.name} (no se guarda ni se exporta)` : '';
    refName.hidden = !ref;
    if (!ref) return;
    show.checked = ref.visible;
    above.checked = ref.above;
    opacity.value = String(Math.round(ref.opacity * 100));
    opacityValue.textContent = `${opacity.value}%`;
  };
  editor.subscribe((kind) => {
    if (kind === 'view') update();
  });
  update();
}
