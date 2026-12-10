import { fullRange, playSequence } from '@pixelforge/core';
import type { Editor } from '../editor';
import { recordVideo, supportedVideoType } from '../export/video';
import { download, safeName } from '../platform/files';
import { el } from './dom';

/** Largest video side, so the encoder is not asked for something huge. */
const MAX_VIDEO_SIDE = 2048;

/** "Exportar video": range (all or a tag), scale, repeats and background; records in real time. */
export function createVideoDialog(editor: Editor): { open: () => void } {
  const range = el('select', { 'aria-label': 'Qué grabar' });
  const scale = el('select', { 'aria-label': 'Escala del video' });
  const loops = el('input', { type: 'number', min: 1, max: 20, step: 1, value: 1, required: true });
  const background = el('select', { 'aria-label': 'Fondo del video' });
  background.append(
    el('option', { value: '#ffffff' }, 'Blanco'),
    el('option', { value: '#000000' }, 'Negro'),
    el('option', { value: 'secondary' }, 'Color secundario'),
  );
  const status = el('p', { class: 'hint', 'aria-live': 'polite' });
  const cancel = el('button', { type: 'button', class: 'text-button' }, 'Cerrar');
  const start = el('button', { type: 'submit', class: 'text-button primary' }, 'Grabar y descargar');
  const form = el(
    'form',
    { method: 'dialog' },
    el('h2', {}, 'Exportar video'),
    el('label', { class: 'field' }, 'Qué grabar', range),
    el(
      'div',
      { class: 'field-row' },
      el('label', { class: 'field' }, 'Escala', scale),
      el('label', { class: 'field' }, 'Repeticiones', loops),
    ),
    el('label', { class: 'field' }, 'Fondo', background),
    el(
      'p',
      { class: 'hint' },
      'WebM. Respeta la duración de cada frame y la dirección del tag. Se graba en tiempo real: deja esta pestaña visible hasta que termine.',
    ),
    status,
    el('div', { class: 'dialog-actions' }, cancel, start),
  );
  const dialog = el('dialog', { class: 'dialog', 'aria-label': 'Exportar video' }, form);
  document.body.append(dialog);

  let recording: AbortController | null = null;

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (recording || !form.reportValidity()) return;
    const project = editor.project;
    const tag = range.value === 'all' ? undefined : project.tags[Number(range.value)];
    const sequence = playSequence(tag ? { from: tag.from, to: tag.to, direction: tag.direction } : fullRange(project));
    const bg = background.value === 'secondary' ? secondaryCss(editor.secondary) : background.value;
    const controller = new AbortController();
    recording = controller;
    start.disabled = true;
    cancel.textContent = 'Cancelar';
    void recordVideo(project, {
      sequence,
      scale: Number(scale.value),
      loops: Number(loops.value),
      background: bg,
      signal: controller.signal,
      onProgress: (done, total) => (status.textContent = `Grabando frame ${done} de ${total}…`),
    })
      .then((result) => {
        const name = `${safeName(project.name)}${tag ? `-${safeName(tag.name, 'tag')}` : ''}.webm`;
        download(result.bytes, name, 'video/webm');
        const drift = Math.round(result.actualMs - result.expectedMs);
        status.textContent = `Listo: ${name}. Dura ${Math.round(result.actualMs)} ms (esperado ${result.expectedMs} ms, diferencia ${drift} ms).`;
        editor.notify(`Video exportado: ${name}`);
      })
      .catch((error: unknown) => {
        status.textContent =
          error instanceof DOMException && error.name === 'AbortError'
            ? 'Grabación cancelada.'
            : `No se pudo grabar: ${error instanceof Error ? error.message : String(error)}`;
      })
      .finally(() => {
        recording = null;
        start.disabled = false;
        cancel.textContent = 'Cerrar';
      });
  });
  const close = (): void => {
    if (recording) recording.abort();
    else dialog.close();
  };
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });

  return {
    open() {
      if (!supportedVideoType()) {
        editor.notify('Este navegador no puede grabar video WebM (prueba con Chrome, Edge o Firefox)');
        return;
      }
      const project = editor.project;
      range.replaceChildren(
        el('option', { value: 'all' }, `Toda la animación (${project.frames.length} frames)`),
        ...project.tags.map((t, i) => el('option', { value: i }, `Tag "${t.name}" (${t.from + 1} a ${t.to + 1})`)),
      );
      const largest = Math.max(project.width, project.height);
      const scales = [1, 2, 4, 8, 16, 32].filter((n) => largest * n <= MAX_VIDEO_SIDE);
      scale.replaceChildren(
        ...scales.map((n) => el('option', { value: n }, `x${n} (${project.width * n}x${project.height * n})`)),
      );
      // Default: the largest scale up to about 512 px, so small sprites are watchable.
      scale.value = String([...scales].reverse().find((n) => largest * n <= 512) ?? 1);
      status.textContent = '';
      dialog.showModal();
    },
  };
}

function secondaryCss(color: number): string {
  return `#${(color >>> 8).toString(16).padStart(6, '0')}`;
}
