import type { Editor } from '../editor';
import { el, iconButton } from './dom';
import { ICONS } from './icons';

export interface TopBarActions {
  newProject: () => void;
  open: () => void;
  save: () => void;
  recent: () => void;
  zoom: (direction: 1 | -1) => void;
  fit: () => void;
  image: () => void;
  video: () => void;
  exportImage: () => void;
  importFile: () => void;
  /** Toggles full screen and resolves to the new state; null where full screen is not possible. */
  fullscreen: (() => Promise<boolean>) | null;
  /** Opens the shortcuts and gestures screen. */
  help: () => void;
}

/** Lets other parts of the UI (the phone layout) open or close the side panel drawer. */
export interface TopBarControls {
  setPanel: (open: boolean) => void;
}

/** File actions, undo/redo, zoom and grid toggle, plus the project title. */
export function mountTopBar(container: HTMLElement, editor: Editor, actions: TopBarActions): TopBarControls {
  const textButton = (label: string, shortcut: string | null, onClick: () => void): HTMLButtonElement => {
    const title = shortcut ? `${label} (${shortcut})` : label;
    const button = el('button', { type: 'button', class: 'text-button', title }, label);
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
  const toggleFullscreen = actions.fullscreen;
  const fullscreen = toggleFullscreen
    ? iconButton('Pantalla completa', null, ICONS['fullscreen'] ?? '', () => {
        toggleFullscreen().then(
          (on) => fullscreen?.setAttribute('aria-pressed', String(on)),
          () => editor.notify('No se pudo cambiar a pantalla completa'),
        );
      })
    : null;
  fullscreen?.setAttribute('aria-pressed', 'false');
  // Leaving browser full screen with Esc or a gesture also updates the button.
  document.addEventListener('fullscreenchange', () =>
    fullscreen?.setAttribute('aria-pressed', String(!!document.fullscreenElement)),
  );

  // Small screens: the side panel is a drawer and the timeline can be folded.
  const app = container.closest('.app');
  const setPanel = (open: boolean): void => {
    app?.classList.toggle('panel-open', open);
    panelButton.setAttribute('aria-expanded', String(open));
    if (open) document.querySelector<HTMLElement>('.panel')?.focus();
  };
  const panelButton = iconButton('Panel: color, paleta, capas y opciones', null, ICONS['panel'] ?? '', () =>
    setPanel(!app?.classList.contains('panel-open')),
  );
  const timelineButton = iconButton('Mostrar u ocultar la línea de tiempo', null, ICONS['timeline'] ?? '', () => {
    const closed = !!app?.classList.toggle('timeline-closed');
    timelineButton.setAttribute('aria-expanded', String(!closed));
  });
  for (const button of [panelButton, timelineButton]) {
    button.classList.add('mobile-only');
    button.setAttribute('aria-expanded', button === panelButton ? 'false' : 'true');
  }
  panelButton.setAttribute('aria-controls', 'side-panel');
  timelineButton.setAttribute('aria-controls', 'timeline');
  document.querySelector('.drawer-backdrop')?.addEventListener('click', () => setPanel(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && app?.classList.contains('panel-open') && !document.querySelector('dialog[open]')) {
      setPanel(false);
    }
  });

  container.append(
    panelButton,
    timelineButton,
    textButton('Nuevo', 'Ctrl+N', actions.newProject),
    textButton('Abrir', 'Ctrl+O', actions.open),
    textButton('Guardar', 'Ctrl+S', actions.save),
    textButton('Recientes', null, actions.recent),
    iconButton('Imagen: tamaño del lienzo, escalar y contorno', null, ICONS['canvasSize'] ?? '', actions.image),
    iconButton('Importar PNG, spritesheet, GIF o proyecto .zip', 'Ctrl+I', ICONS['import'] ?? '', actions.importFile),
    iconButton(
      'Exportar PNG, spritesheet, GIF, secuencia o proyecto .zip',
      'Ctrl+E',
      ICONS['export'] ?? '',
      actions.exportImage,
    ),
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
    ...(fullscreen ? [fullscreen] : []),
    iconButton('Ayuda: atajos y gestos', '?', ICONS['help'] ?? '', actions.help),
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
  return { setPanel };
}
