import { createProject, PRESET_PALETTES, ProjectValidationError, type NewProjectOptions } from '@pixelforge/core';
import { Editor } from './editor';
import { attachCanvasInput } from './input/canvasInput';
import { attachShortcuts } from './input/shortcuts';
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
import { mountViewPanel } from './ui/viewPanel';
import { fitViewport, stepZoom, zoomAt } from './viewport';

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

const actions = {
  async newProject() {
    if (!confirmDiscard()) return;
    const values = await newProjectDialog.ask();
    if (!values) return;
    editor.setProject(newProject(values));
    saveTarget = null;
    fit();
  },
  async open() {
    if (!confirmDiscard()) return;
    try {
      const result = await storage.open();
      if (!result) return;
      editor.setProject(result.project);
      saveTarget = result.target;
      fit();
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
      editor.notify(storage.mode === 'folder' ? 'Proyecto guardado' : 'Proyecto descargado como .zip');
    } catch (error) {
      showError('guardar el proyecto', error);
    }
  },
  zoom,
  fit,
};

const player = new Player(editor);
const stepFrame = (direction: 1 | -1): void => {
  player.stop();
  const count = editor.project.frames.length;
  editor.selectFrame((editor.frameIndex + direction + count) % count);
};

new Renderer(canvas, editor);
const imageDialog = createImageDialog(editor);
const transformDialog = createTransformDialog(editor);
const videoDialog = createVideoDialog(editor);
const exportDialog = createExportDialog(editor, videoDialog.open);
const importDialog = createImportDialog(
  editor,
  (project) => {
    editor.setProject(project);
    saveTarget = null;
    fit();
  },
  confirmDiscard,
);
mountTopBar(query('#topbar'), editor, {
  newProject: () => void actions.newProject(),
  open: () => void actions.open(),
  save: () => void actions.save(),
  zoom,
  fit,
  image: imageDialog.open,
  video: videoDialog.open,
  exportImage: exportDialog.open,
  importFile: () => void importDialog.open(),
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

window.addEventListener('beforeunload', (event) => {
  if (editor.dirty) event.preventDefault();
});

fit();

// Development only: lets the end-to-end check read editor state. Not included in the build.
if (import.meta.env.DEV) Object.assign(window, { pixelforge: editor });
