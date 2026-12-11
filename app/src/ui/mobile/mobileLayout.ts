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

/** Same condition as the media query in mobile.css. */
const PORTRAIT = window.matchMedia('(max-width: 900px) and (orientation: portrait)');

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
 * where the file actions move into the side panel and the timeline is a sheet.
 */
export function mountMobileLayout(app: HTMLElement, deps: MobileLayoutDeps): void {
  const { editor, player } = deps;
  const openSection = (selector: string): void => {
    deps.setPanel(true);
    document.querySelector(selector)?.scrollIntoView({ block: 'start' });
  };

  // File actions (the top bar) move into the side panel, where the palette was:
  // the palette takes the top of the screen instead (Anne's design).
  const topbar = app.querySelector<HTMLElement>('#topbar');
  const palettePanel = app.querySelector<HTMLElement>('#palette-panel');
  const home = document.createComment('topbar');
  topbar?.before(home);
  const placeTopbar = (): void => {
    if (!topbar || !palettePanel) return;
    if (PORTRAIT.matches) palettePanel.before(topbar);
    else home.after(topbar);
  };
  PORTRAIT.addEventListener('change', placeTopbar);
  placeTopbar();
  // An action from the panel closes it, so the canvas is free again.
  topbar?.addEventListener('click', (event) => {
    if (PORTRAIT.matches && (event.target as Element).closest('button')) deps.setPanel(false);
  });
  const menuButton = iconButton('Menú: nuevo, abrir, guardar, exportar y ayuda', null, ICONS['menu'] ?? '', () =>
    openSection('#topbar'),
  );
  menuButton.setAttribute('aria-controls', 'side-panel');
  menuButton.classList.add('m-menu');

  // Timeline as a sheet over the bottom rows.
  // It opens right under the frames row (where its button is) and leaves the bottom
  // rows, with the menu and the tools, uncovered.
  const toggleTimeline = (): boolean => {
    const open = app.classList.toggle('timeline-sheet-open');
    const timeline = app.querySelector<HTMLElement>('#timeline');
    if (open && timeline) timeline.style.top = `${frames.getBoundingClientRect().bottom}px`;
    return open;
  };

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
  if (stage) {
    mountCanvasButtons(stage, deps.canvas, editor, deps.fit);
    mountFoldTabs(app, stage);
  }
}

const FOLD_KEY = 'pixelforge.mobileHidden';

/**
 * Two small tabs on the edges of the canvas: one hides the palette and frames
 * rows, the other the rows below the canvas, so the drawing gets that room.
 * The choice is remembered on this device.
 */
function mountFoldTabs(app: HTMLElement, stage: HTMLElement): void {
  const saved = readFolds();
  const tab = (part: 'top' | 'bottom'): HTMLButtonElement => {
    const what = part === 'top' ? 'la paleta y los fotogramas' : 'las capas y las herramientas';
    const button = iconButton(`Mostrar u ocultar ${what}`, null, '', () => {
      saved[part] = !saved[part];
      apply();
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify(saved));
      } catch {
        // Storage full or blocked: the choice just is not remembered.
      }
    });
    button.classList.add('m-only', 'm-fold', `m-fold-${part}`);
    return button;
  };
  const top = tab('top');
  const bottom = tab('bottom');
  const apply = (): void => {
    app.classList.toggle('hide-top', saved.top);
    app.classList.toggle('hide-bottom', saved.bottom);
    // The arrow points where the rows go (or come back from).
    top.innerHTML = ICONS[saved.top ? 'chevronDown' : 'chevronUp'] ?? '';
    bottom.innerHTML = ICONS[saved.bottom ? 'chevronUp' : 'chevronDown'] ?? '';
    top.setAttribute('aria-expanded', String(!saved.top));
    bottom.setAttribute('aria-expanded', String(!saved.bottom));
  };
  apply();
  stage.append(top, bottom);
}

function readFolds(): { top: boolean; bottom: boolean } {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}');
    const record = (value ?? {}) as Record<string, unknown>;
    return { top: record['top'] === true, bottom: record['bottom'] === true };
  } catch {
    return { top: false, bottom: false };
  }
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
