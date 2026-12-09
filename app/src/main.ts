import { createProject, ProjectValidationError } from '@pixelforge/core';
import { Editor } from './editor';
import { attachCanvasInput } from './input/canvasInput';
import { attachShortcuts } from './input/shortcuts';
import { createStorage, type SaveTarget } from './platform/storage';
import { Renderer } from './render/renderer';
import './styles.css';
import { mountColorPanel } from './ui/colorPanel';
import { createNewProjectDialog } from './ui/newProjectDialog';
import { mountToolbar } from './ui/toolbar';
import { mountToolOptions } from './ui/toolOptions';
import { mountTopBar } from './ui/topBar';
import { fitViewport, stepZoom, zoomAt } from './viewport';

function query<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Falta el elemento ${selector}`);
  return node;
}

const canvas = query<HTMLCanvasElement>('#canvas');
const status = query<HTMLElement>('#status');
const editor = new Editor(createProject({ name: 'Sin título', width: 32, height: 32 }));
const storage = createStorage();
const newProjectDialog = createNewProjectDialog();
let saveTarget: SaveTarget | null = null;

const fit = (): void => {
  const { width, height } = editor.project;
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
    editor.setProject(createProject(values));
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
      status.textContent = storage.mode === 'folder' ? 'Proyecto guardado' : 'Proyecto descargado como .zip';
    } catch (error) {
      showError('guardar el proyecto', error);
    }
  },
  zoom,
  fit,
};

new Renderer(canvas, editor);
mountTopBar(query('#topbar'), editor, {
  newProject: () => void actions.newProject(),
  open: () => void actions.open(),
  save: () => void actions.save(),
  zoom,
  fit,
});
mountToolbar(query('#toolbar'), editor);
mountColorPanel(query('#color-panel'), editor);
mountToolOptions(query('#tool-options'), editor);

const isSpaceHeld = attachShortcuts(editor, {
  newProject: () => void actions.newProject(),
  open: () => void actions.open(),
  save: () => void actions.save(),
  zoom,
  fit,
});
attachCanvasInput(canvas, editor, {
  isSpaceHeld,
  onHover: (pixel) => {
    const inside =
      pixel && pixel.x >= 0 && pixel.y >= 0 && pixel.x < editor.project.width && pixel.y < editor.project.height;
    status.textContent = inside ? `${pixel.x}, ${pixel.y}` : '';
  },
});

window.addEventListener('beforeunload', (event) => {
  if (editor.dirty) event.preventDefault();
});

fit();
