import { setLayerProps } from '@pixelforge/core';
import type { Editor } from '../../editor';
import type { Player } from '../../playback/player';
import { el, iconButton } from '../dom';
import { ICONS } from '../icons';
import { mountCanvasButtons } from './canvasButtons';
import { mountFrameStrip } from './frameStrip';
import { mountLayerStrip } from './layerStrip';
import { mountPaletteStrip } from './paletteStrip';
import './mobile.css';

export interface MobileLayoutDeps {
  editor: Editor;
  player: Player;
  canvas: HTMLCanvasElement;
  fit: () => void;
  setPanel: (open: boolean) => void;
  togglePreview: () => void;
  openImage: () => void;
}

/**
 * Phone layout in portrait (see mobile.css): palette and frames on top, floating
 * move and zoom buttons on the canvas, layers and two rows of tools below. The
 * elements exist at every size; CSS shows them only on narrow portrait screens,
 * where the top bar becomes the "Menú" sheet and the timeline a sheet of its own.
 */
export function mountMobileLayout(app: HTMLElement, deps: MobileLayoutDeps): void {
  const { editor, player } = deps;
  const openSection = (selector: string): void => {
    setMenu(false);
    deps.setPanel(true);
    document.querySelector(selector)?.scrollIntoView({ block: 'start' });
  };

  // Top bar as a menu sheet.
  const setMenu = (open: boolean): void => {
    app.classList.toggle('menu-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
  };
  const menuButton = iconButton('Menú: archivo, exportar, zoom y ayuda', null, ICONS['menu'] ?? '', () =>
    setMenu(!app.classList.contains('menu-open')),
  );
  menuButton.setAttribute('aria-controls', 'topbar');
  menuButton.setAttribute('aria-expanded', 'false');
  // Any action in the menu closes it, and so do the backdrop and Escape.
  document.querySelector('#topbar')?.addEventListener('click', (event) => {
    if ((event.target as Element).closest('button')) setMenu(false);
  });
  document.querySelector('.drawer-backdrop')?.addEventListener('click', () => setMenu(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setMenu(false);
  });

  // Timeline as a sheet over the bottom rows.
  const toggleTimeline = (): boolean => app.classList.toggle('timeline-sheet-open');

  const palette = el('section', { class: 'm-only m-palette', 'aria-label': 'Paleta rápida' });
  mountPaletteStrip(palette, editor);

  const frames = el('section', { class: 'm-only m-frames', 'aria-label': 'Fotogramas' });
  mountFrameStrip(frames, editor, player, { openColor: () => openSection('#color-panel'), toggleTimeline });

  const layers = el('section', { class: 'm-only m-layers', 'aria-label': 'Capas' });
  const layerLabel = mountLayerStrip(layers, editor, () => openSection('#layers-panel'));

  const visibility = iconButton('Mostrar u ocultar la capa', null, ICONS['eye'] ?? '', () =>
    editor.run(setLayerProps(editor.project, editor.activeLayerId, { visible: !editor.layer.visible })),
  );
  const quick = el(
    'div',
    { class: 'm-only m-quick' },
    layerLabel,
    el(
      'div',
      { class: 'm-quick-buttons' },
      iconButton('Opciones de la herramienta', null, ICONS['sliders'] ?? '', () => openSection('#tool-options')),
      iconButton('Panel de capas', null, ICONS['layers'] ?? '', () => openSection('#layers-panel')),
      visibility,
      iconButton('Más: color, paleta, capas, opciones y vista', null, ICONS['more'] ?? '', () =>
        openSection('#color-panel'),
      ),
      menuButton,
    ),
  );
  const updateVisibility = (): void => {
    visibility.innerHTML = ICONS[editor.layer.visible ? 'eye' : 'eyeOff'] ?? '';
    visibility.setAttribute('aria-pressed', String(!editor.layer.visible));
  };
  editor.subscribe((kind) => {
    if (kind === 'selection' || kind === 'structure' || kind === 'project' || kind === 'history') updateVisibility();
  });
  updateVisibility();

  // Mobile-first DOM order: these come before the panels, so on phones they are found first.
  app.prepend(palette, frames);
  app.querySelector('#toolbar')?.before(quick, layers);

  mountToolExtras(app, deps, toggleTimeline, openSection);
  const stage = app.querySelector<HTMLElement>('.stage');
  if (stage) mountCanvasButtons(stage, deps.canvas, editor, deps.fit);
}

/** Actions added after the tools on phones, so they sit in the same two scrolling rows. */
function mountToolExtras(
  app: HTMLElement,
  deps: MobileLayoutDeps,
  toggleTimeline: () => boolean,
  openSection: (selector: string) => void,
): void {
  const { editor } = deps;
  const toolbar = app.querySelector('#toolbar');
  if (!toolbar) return;
  const undo = iconButton('Deshacer', null, ICONS['undo'] ?? '', () => editor.undo());
  const redo = iconButton('Rehacer', null, ICONS['redo'] ?? '', () => editor.redo());
  const grid = iconButton('Rejilla', null, ICONS['grid'] ?? '', () => {
    editor.showGrid = !editor.showGrid;
    editor.emit('view');
  });
  const timeline = iconButton('Línea de tiempo', null, ICONS['timeline'] ?? '', () => {
    timeline.setAttribute('aria-pressed', String(toggleTimeline()));
  });
  const extras = [
    undo,
    redo,
    iconButton('Paleta y color', null, ICONS['palette'] ?? '', () => openSection('#palette-panel')),
    timeline,
    grid,
    iconButton('Imagen: tamaño del lienzo, escalar y contorno', null, ICONS['canvasSize'] ?? '', deps.openImage),
    iconButton('Ventana de vista previa', null, ICONS['windows'] ?? '', deps.togglePreview),
  ];
  for (const button of extras) button.classList.add('m-only');
  toolbar.append(...extras);

  const update = (): void => {
    undo.disabled = !editor.history.canUndo;
    redo.disabled = !editor.history.canRedo;
    grid.classList.toggle('active', editor.showGrid);
    grid.setAttribute('aria-pressed', String(editor.showGrid));
    timeline.setAttribute('aria-pressed', String(app.classList.contains('timeline-sheet-open')));
  };
  editor.subscribe((kind) => {
    if (kind === 'history' || kind === 'view' || kind === 'project') update();
  });
  update();
}
