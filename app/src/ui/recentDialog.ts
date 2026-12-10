import { deleteRecent, listRecent, type RecentSummary } from '../platform/autosave';
import { el } from './dom';

const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });

/** Object URL for a stored PNG thumbnail; freed when the list is redrawn. */
function thumbnailUrl(bytes: Uint8Array, urls: string[]): string {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
  urls.push(url);
  return url;
}

/**
 * "Recientes": the projects kept by the autosave, newest first. Opening one
 * loads its local copy; deleting removes only that copy, never a file on disk.
 */
export function createRecentDialog(onOpen: (id: string) => void): { open: () => Promise<void> } {
  const list = el('ul', { class: 'recent-list' });
  const info = el('p', { class: 'hint' });
  const close = el('button', { type: 'button', class: 'text-button' }, 'Cerrar');
  const dialog = el(
    'dialog',
    { class: 'dialog dialog-wide', 'aria-label': 'Proyectos recientes' },
    el('h2', {}, 'Recientes'),
    info,
    list,
    el('div', { class: 'dialog-actions' }, close),
  );
  document.body.append(dialog);
  close.addEventListener('click', () => dialog.close());

  let urls: string[] = [];
  const render = async (): Promise<void> => {
    for (const url of urls) URL.revokeObjectURL(url);
    urls = [];
    let items: RecentSummary[];
    try {
      items = await listRecent();
    } catch {
      info.textContent = 'Este navegador no permite guardar copias locales (IndexedDB bloqueado).';
      list.replaceChildren();
      return;
    }
    info.textContent = items.length
      ? 'Copias guardadas en este navegador. Abrir no cambia tus archivos.'
      : 'Todavía no hay proyectos recientes. Se agregan al abrir, guardar o editar un proyecto.';
    list.replaceChildren(
      ...items.map((item) => {
        const openButton = el(
          'button',
          { type: 'button', class: 'recent-open', title: `Abrir ${item.name}` },
          el('img', { class: 'recent-thumb', alt: '', src: thumbnailUrl(item.thumbnail, urls) }),
          el(
            'span',
            { class: 'recent-text' },
            el('strong', {}, item.name),
            el(
              'span',
              { class: 'hint' },
              `${item.width}x${item.height}, ${item.frames} frame${item.frames === 1 ? '' : 's'} · ${dateFormat.format(item.updated)}${item.unsaved ? ' · sin guardar' : ''}`,
            ),
          ),
        );
        openButton.addEventListener('click', () => {
          dialog.close();
          onOpen(item.id);
        });
        const remove = el(
          'button',
          { type: 'button', class: 'text-button', 'aria-label': `Quitar ${item.name} de recientes` },
          'Quitar',
        );
        remove.addEventListener('click', () => {
          if (
            item.unsaved &&
            !confirm(`"${item.name}" tiene cambios que no están en ningún archivo. ¿Quitar la copia?`)
          )
            return;
          void deleteRecent(item.id).then(render);
        });
        return el('li', { class: 'recent-item' }, openButton, remove);
      }),
    );
  };

  return {
    async open() {
      await render();
      dialog.showModal();
    },
  };
}

/** Asks whether to recover the copy left by an unexpected close. */
export function askRecovery(item: RecentSummary): Promise<boolean> {
  return new Promise((resolve) => {
    const recover = el('button', { type: 'button', class: 'text-button primary' }, 'Recuperar');
    const skip = el('button', { type: 'button', class: 'text-button' }, 'Ahora no');
    const dialog = el(
      'dialog',
      { class: 'dialog', 'aria-label': 'Recuperar trabajo' },
      el('h2', {}, 'Recuperar trabajo'),
      el(
        'p',
        {},
        `"${item.name}" tenía cambios sin guardar cuando se cerró la página (${dateFormat.format(item.updated)}).`,
      ),
      el('p', { class: 'hint' }, 'Si no lo recuperas ahora, la copia sigue en Recientes.'),
      el('div', { class: 'dialog-actions' }, skip, recover),
    );
    document.body.append(dialog);
    const done = (value: boolean): void => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    recover.addEventListener('click', () => done(true));
    skip.addEventListener('click', () => done(false));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      done(false);
    });
    dialog.showModal();
    recover.focus();
  });
}
