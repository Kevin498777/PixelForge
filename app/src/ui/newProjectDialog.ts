import { el } from './dom';

export interface NewProjectValues {
  name: string;
  width: number;
  height: number;
}

/** Canvas sizes allowed by the "Nuevo proyecto" dialog. */
export const NEW_PROJECT_MIN = 8;
export const NEW_PROJECT_MAX = 512;

/** Builds the dialog once; `ask` opens it and resolves to the values, or null if cancelled. */
export function createNewProjectDialog(): { ask: () => Promise<NewProjectValues | null> } {
  const numberInput = (value: number): HTMLInputElement =>
    el('input', { type: 'number', min: NEW_PROJECT_MIN, max: NEW_PROJECT_MAX, step: 1, value, required: true });
  const name = el('input', { type: 'text', value: 'Sin título', required: true, maxlength: 80 });
  const width = numberInput(32);
  const height = numberInput(32);
  const cancel = el('button', { type: 'button', class: 'text-button' }, 'Cancelar');
  const create = el('button', { type: 'submit', class: 'text-button primary' }, 'Crear');

  const form = el(
    'form',
    { method: 'dialog' },
    el('h2', {}, 'Nuevo proyecto'),
    el('label', { class: 'field' }, 'Nombre', name),
    el(
      'div',
      { class: 'field-row' },
      el('label', { class: 'field' }, 'Ancho', width),
      el('label', { class: 'field' }, 'Alto', height),
    ),
    el('p', { class: 'hint' }, `Entre ${NEW_PROJECT_MIN} y ${NEW_PROJECT_MAX} píxeles.`),
    el('div', { class: 'dialog-actions' }, cancel, create),
  );
  const dialog = el('dialog', { class: 'dialog', 'aria-label': 'Nuevo proyecto' }, form);
  document.body.append(dialog);

  return {
    ask() {
      return new Promise((resolve) => {
        const finish = (values: NewProjectValues | null): void => {
          dialog.removeEventListener('close', onClose);
          form.removeEventListener('submit', onSubmit);
          cancel.removeEventListener('click', onCancel);
          if (dialog.open) dialog.close();
          resolve(values);
        };
        const onSubmit = (event: SubmitEvent): void => {
          event.preventDefault();
          // The inputs' min/max/step make the form invalid otherwise, so these are in range here.
          if (!form.reportValidity()) return;
          finish({ name: name.value.trim() || 'Sin título', width: Number(width.value), height: Number(height.value) });
        };
        const onCancel = (): void => finish(null);
        const onClose = (): void => finish(null);
        form.addEventListener('submit', onSubmit);
        cancel.addEventListener('click', onCancel);
        dialog.addEventListener('close', onClose);
        dialog.showModal();
        width.focus();
      });
    },
  };
}
