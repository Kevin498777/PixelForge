import type { Editor } from '../editor';
import { el, iconButton } from './dom';
import { ICONS } from './icons';

export interface TopBarActions {
  newProject: () => void;
  open: () => void;
  save: () => void;
  zoom: (direction: 1 | -1) => void;
  fit: () => void;
  image: () => void;
  video: () => void;
  exportImage: () => void;
  importFile: () => void;
}

/** File actions, undo/redo, zoom and grid toggle, plus the project title. */
export function mountTopBar(container: HTMLElement, editor: Editor, actions: TopBarActions): void {
  const textButton = (label: string, shortcut: string, onClick: () => void): HTMLButtonElement => {
    const button = el('button', { type: 'button', class: 'text-button', title: `${label} (${shortcut})` }, label);
    button.addEventListener('click', onClick);
    return button;
  };

  const undo = iconButton('Deshacer', 'Ctrl+Z', ICONS['undo'] ?? '', () => editor.undo());
  const redo = iconButton('Rehacer', 'Ctrl+Y', ICONS['redo'] ?? '', () => editor.redo());
  const zoomLabel = el('span', { class: 'zoom-label', 'aria-live': 'polite' });
  const grid = iconButton('Rejilla', null, ICONS['grid'] ?? '', () => {
    editor.showGrid = !editor.showGrid;
    editor.emit('view');
  });
  const title = el('span', { class: 'project-title' });

  container.append(
    textButton('Nuevo', 'Ctrl+N', actions.newProject),
    textButton('Abrir', 'Ctrl+O', actions.open),
    textButton('Guardar', 'Ctrl+S', actions.save),
    iconButton('Imagen: tamaño del lienzo, escalar y contorno', null, ICONS['canvasSize'] ?? '', actions.image),
    iconButton('Importar PNG, spritesheet, GIF o proyecto .zip', 'Ctrl+I', ICONS['import'] ?? '', actions.importFile),
    iconButton('Exportar PNG, spritesheet, GIF o secuencia', 'Ctrl+E', ICONS['export'] ?? '', actions.exportImage),
    iconButton('Exportar video', null, ICONS['video'] ?? '', actions.video),
    el('span', { class: 'separator' }),
    undo,
    redo,
    el('span', { class: 'separator' }),
    iconButton('Alejar', '-', ICONS['zoomOut'] ?? '', () => actions.zoom(-1)),
    zoomLabel,
    iconButton('Acercar', '+', ICONS['zoomIn'] ?? '', () => actions.zoom(1)),
    iconButton('Ajustar a la pantalla', '0', ICONS['fit'] ?? '', actions.fit),
    grid,
    title,
  );

  const update = (): void => {
    undo.disabled = !editor.history.canUndo;
    redo.disabled = !editor.history.canRedo;
    const zoom = editor.viewport.zoom;
    zoomLabel.textContent = `${zoom < 1 ? zoom.toFixed(2) : zoom}x`;
    grid.classList.toggle('active', editor.showGrid);
    grid.setAttribute('aria-pressed', String(editor.showGrid));
    const { name, width, height } = editor.project;
    title.textContent = `${editor.dirty ? '* ' : ''}${name} (${width}x${height})`;
    document.title = `${editor.dirty ? '* ' : ''}${name} - PixelForge`;
  };
  editor.subscribe((kind) => {
    if (kind === 'history' || kind === 'view' || kind === 'project') update();
  });
  update();
}
