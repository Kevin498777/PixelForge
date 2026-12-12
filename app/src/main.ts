import {
  createProject,
  PRESET_PALETTES,
  ProjectValidationError,
  type NewProjectOptions,
  type Project,
} from '@pixelforge/core';
import { Editor } from './editor';
import { attachCanvasInput } from './input/canvasInput';
import { attachShortcuts } from './input/shortcuts';
import { Autosave, findRecovery, loadRecent, markRecentSaved } from './platform/autosave';
import { appReady, handleBackButton, isNative, setImmersive } from './platform/native';
import { closeTopmost } from './input/backButton';
import { registerServiceWorker } from './platform/pwa';
import { createStorage, type SaveTarget } from './platform/storage';
import { Player } from './playback/player';
import { Renderer } from './render/renderer';
import './styles.css';
import { mountColorPanel } from './ui/colorPanel';
import { mountLayersPanel } from './ui/layersPanel';
import { mountPalettePanel } from './ui/palettePanel';
import { createNewProjectDialog } from './ui/newProjectDialog';
import { mountPreviewWindow } from './ui/previewWindow';
import { mountTimeline } from './ui/timeline';
import { mountToolbar } from './ui/toolbar';
import { mountToolOptions } from './ui/toolOptions';
import { mountTopBar } from './ui/topBar';
import { createImageDialog } from './ui/imageDialog';
import { createTransformDialog } from './ui/transformDialog';
import { createTextDialog } from './ui/textDialog';
import { createVideoDialog } from './ui/videoDialog';
import { createExportDialog } from './ui/exportDialog';
import { createImportDialog } from './ui/importDialog';
import { el } from './ui/dom';
import { askRecovery, createRecentDialog } from './ui/recentDialog';
import { createHelpDialog } from './ui/helpDialog';
import { mountViewPanel } from './ui/viewPanel';
import { fitViewport, stepZoom, zoomAt } from './viewport';
import { mountMobileLayout } from './ui/mobile/mobileLayout';

function query<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Falta el elemento ${selector}`);
  return node;
}

const canvas = query<HTMLCanvasElement>('#canvas');
const status = query<HTMLElement>('#status');
/** New projects start with a preset palette so there is something to pick from. */
const newProject = (options: NewProjectOptions) => ({
  ...createProject(options),
  palette: [...(PRESET_PALETTES[0]?.colors ?? [])],
});
const editor = new Editor(newProject({ name: 'Sin título', width: 32, height: 32 }));
const storage = createStorage();
const newProjectDialog = createNewProjectDialog();
let saveTarget: SaveTarget | null = null;

const fit = (): void => {
  const { width, height } = editor.project;
  if (editor.tileMode) {
    // Fit the 3x3 tiles, with the real canvas in the middle.
    const view = fitViewport(width * 3, height * 3, canvas.clientWidth, canvas.clientHeight);
    editor.setViewport({ ...view, x: view.x + width * view.zoom, y: view.y + height * view.zoom });
    return;
  }
  editor.setViewport(fitViewport(width, height, canvas.clientWidth, canvas.clientHeight));
};
const zoom = (direction: 1 | -1): void => {
  const next = stepZoom(editor.viewport.zoom, direction);
  editor.setViewport(zoomAt(editor.viewport, next, canvas.clientWidth / 2, canvas.clientHeight / 2));
};

function showError(action: string, error: unknown): void {
  const detail =
    error instanceof ProjectValidationError
      ? error.issues.join('\n')
      : error instanceof Error
        ? error.message
        : String(error);
  alert(`No se pudo ${action}.\n\n${detail}`);
}

const confirmDiscard = (): boolean => !editor.dirty || confirm('Hay cambios sin guardar. ¿Descartarlos?');
const autosave = new Autosave(editor);

/** Shows a project that was created, opened, imported or recovered. */
function showProject(project: Project, target: SaveTarget | null, recentId?: string): void {
  editor.setProject(project);
  saveTarget = target;
  fit();
  void autosave.track(target, recentId);
}

async function openRecent(id: string, recovered = false): Promise<void> {
  try {
    const found = await loadRecent(id);
    if (!found) {
      editor.notify('Esa copia ya no está');
      return;
    }
    const { project, record } = found;
    const target: SaveTarget | null = record.dir
      ? { kind: 'folder', dir: record.dir }
      : record.deviceName
        ? { kind: 'device', name: record.deviceName }
        : null;
    showProject(project, target, id);
    if (record.unsaved) editor.markUnsaved();
    editor.notify(recovered ? 'Trabajo recuperado' : `Abierto desde recientes: ${project.name}`);
  } catch (error) {
    showError('abrir la copia reciente', error);
  }
}

const actions = {
  async newProject() {
    if (!confirmDiscard()) return;
    const values = await newProjectDialog.ask();
    if (!values) return;
    showProject(newProject(values), null);
  },
  async open() {
    if (!confirmDiscard()) return;
    try {
      const result = await storage.open();
      if (!result) return;
      showProject(result.project, result.target);
    } catch (error) {
      showError('abrir el proyecto', error);
    }
  },
  async save() {
    try {
      const result = await storage.save(editor.project, saveTarget);
      if (!result) return;
      saveTarget = result.target;
      editor.markSaved();
      autosave.saved(result.target);
      editor.notify(result.message);
    } catch (error) {
      showError('guardar el proyecto', error);
    }
  },
  async recent() {
    await recentDialog.open();
  },
  zoom,
  fit,
};
const recentDialog = createRecentDialog((id) => {
  if (confirmDiscard()) void openRecent(id);
});

const player = new Player(editor);
const stepFrame = (direction: 1 | -1): void => {
  player.stop();
  const count = editor.project.frames.length;
  editor.selectFrame((editor.frameIndex + direction + count) % count);
};

new Renderer(canvas, editor);
const imageDialog = createImageDialog(editor);
/**
 * Full screen: immersive mode (no status or navigation bar) in the Android app,
 * the Fullscreen API in browsers that have it. Off on iPhone Safari.
 */
const fullscreen = {
  available: isNative() || document.fullscreenEnabled,
  immersive: false,
  toggle(): Promise<boolean> {
    if (isNative()) {
      return setImmersive(!fullscreen.immersive).then((on) => (fullscreen.immersive = on));
    }
    const leave = !!document.fullscreenElement;
    return (leave ? document.exitFullscreen() : document.documentElement.requestFullscreen()).then(() => !leave);
  },
};
const helpDialog = createHelpDialog();
const transformDialog = createTransformDialog(editor);
const videoDialog = createVideoDialog(editor);
const exportDialog = createExportDialog(editor, videoDialog.open);
const importDialog = createImportDialog(editor, (project) => showProject(project, null), confirmDiscard);
const topBar = mountTopBar(query('#topbar'), editor, {
  newProject: () => void actions.newProject(),
  open: () => void actions.open(),
  save: () => void actions.save(),
  recent: () => void actions.recent(),
  zoom,
  fit,
  image: imageDialog.open,
  video: videoDialog.open,
  exportImage: exportDialog.open,
  importFile: () => void importDialog.open(),
  fullscreen: fullscreen.available ? fullscreen.toggle : null,
  help: helpDialog.open,
});
mountToolbar(query('#toolbar'), editor);
mountColorPanel(query('#color-panel'), editor);
mountPalettePanel(query('#palette-panel'), editor);
mountToolOptions(query('#tool-options'), editor, transformDialog.open);
mountLayersPanel(query('#layers-panel'), editor);
mountViewPanel(query('#view-panel'), editor, fit);
const textDialog = createTextDialog(editor);
editor.requestText = textDialog.open;
const preview = mountPreviewWindow(query('.stage'), editor);
mountTimeline(query('#timeline'), editor, player, preview.toggle);
mountMobileLayout(query('.app'), {
  editor,
  player,
  canvas,
  fit,
  setPanel: topBar.setPanel,
  togglePreview: preview.toggle,
  openImage: imageDialog.open,
});

const isSpaceHeld = attachShortcuts(editor, {
  newProject: () => void actions.newProject(),
  open: () => void actions.open(),
  save: () => void actions.save(),
  zoom,
  fit,
  stepFrame,
  togglePlay: () => player.toggle(),
  exportImage: exportDialog.open,
  importFile: () => void importDialog.open(),
  help: helpDialog.open,
});

// Status bar: cursor coordinates, or a message for a few seconds.
let coords = '';
let messageTimer: ReturnType<typeof setTimeout> | null = null;
const showStatus = (): void => {
  status.textContent = messageTimer ? editor.statusMessage : coords;
};
editor.subscribe((kind) => {
  if (kind !== 'status') return;
  if (messageTimer) clearTimeout(messageTimer);
  messageTimer = setTimeout(() => {
    messageTimer = null;
    showStatus();
  }, 3000);
  showStatus();
});
attachCanvasInput(canvas, editor, {
  isSpaceHeld,
  onHover: (pixel) => {
    const inside =
      pixel && pixel.x >= 0 && pixel.y >= 0 && pixel.x < editor.project.width && pixel.y < editor.project.height;
    coords = inside ? `${pixel.x}, ${pixel.y}` : '';
    showStatus();
  },
  beforeDraw: () => player.stop(),
});

/** Set while switching to a new app version: the autosave already holds the work. */
let updating = false;
window.addEventListener('beforeunload', (event) => {
  if (editor.dirty && !updating) event.preventDefault();
});

registerServiceWorker(
  async () => {
    await autosave.flush();
    updating = true;
  },
  (apply) => {
    const button = el('button', { type: 'button', class: 'text-button primary' }, 'Actualizar');
    const later = el('button', { type: 'button', class: 'text-button', 'aria-label': 'Ahora no' }, 'Ahora no');
    const bar = el(
      'div',
      { class: 'update-bar', role: 'status' },
      'Hay una versión nueva de PixelForge.',
      later,
      button,
    );
    button.addEventListener('click', () => {
      button.disabled = true;
      apply();
    });
    later.addEventListener('click', () => bar.remove());
    query('.stage').append(bar);
  },
);

fit();

// When the canvas area changes size (rotating the phone, folding the timeline, opening
// panels), keep the image where it was relative to the center instead of drifting off screen.
let lastSize = { width: canvas.clientWidth, height: canvas.clientHeight };
new ResizeObserver(() => {
  const size = { width: canvas.clientWidth, height: canvas.clientHeight };
  const view = editor.viewport;
  editor.setViewport({
    ...view,
    x: view.x + (size.width - lastSize.width) / 2,
    y: view.y + (size.height - lastSize.height) / 2,
  });
  lastSize = size;
}).observe(canvas);

// After an unexpected close, offer the copy that had unsaved changes; on the very
// first visit, show the short tutorial instead.
void (async () => {
  try {
    const item = await findRecovery();
    if (!item) return helpDialog.maybeShowTutorial();
    if (await askRecovery(item)) await openRecent(item.id, true);
    else await markRecentSaved(item.id);
  } catch {
    // IndexedDB unavailable (e.g. some private modes): nothing to recover.
    helpDialog.maybeShowTutorial();
  }
})();

// Development only: lets the end-to-end check read editor state. Not included in the build.
if (import.meta.env.DEV) Object.assign(window, { pixelforge: editor });

// Android app: hide the launch screen once the editor is on screen; Back closes
// what is open before sending the app to the background.
if (isNative()) {
  requestAnimationFrame(() => {
    void appReady().catch(() => undefined);
  });
  handleBackButton(() =>
    closeTopmost(editor, {
      stopPlaying: () => {
        if (!player.playing) return false;
        player.stop();
        return true;
      },
    }),
  );
}
