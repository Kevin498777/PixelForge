// Copy, cut, paste, delete, flip and rotate on the selection (or the whole layer).
import {
  cloneCel,
  extractSelection,
  flipFloating,
  PixelRecorder,
  rotateFloating,
  brushFromPixels,
  MAX_CUSTOM_BRUSH,
  selectAll,
  type FloatingImage,
} from '@pixelforge/core';
import type { Editor } from './editor';
import { saveBrush } from './platform/brushStore';

/** In-memory clipboard: keeps pixels between frames and layers of this tab. */
let clipboard: FloatingImage | null = null;

const cloneFloating = (f: FloatingImage): FloatingImage => ({
  image: cloneCel(f.image),
  mask: new Uint8Array(f.mask),
  x: f.x,
  y: f.y,
});

export function hasClipboard(): boolean {
  return clipboard !== null;
}

/** What copy/cut take: the floating pixels, the selection, or the whole active cel. */
function currentPixels(editor: Editor): FloatingImage | null {
  if (editor.floating) return editor.floating.image;
  const cel = editor.activeCel;
  if (!cel) return null;
  return extractSelection(cel, editor.selection ?? selectAll(cel.width, cel.height));
}

export function copySelection(editor: Editor): void {
  const pixels = currentPixels(editor);
  if (!pixels) {
    editor.notify('No hay nada que copiar en esta celda');
    return;
  }
  clipboard = cloneFloating(pixels);
  editor.notify('Copiado');
}

export function cutSelection(editor: Editor): void {
  const pixels = currentPixels(editor);
  if (!pixels) return;
  clipboard = cloneFloating(pixels);
  deleteSelection(editor, 'Cortar', true);
}

/** Pastes as floating pixels at the place they were copied from, on the active layer and frame. */
export function paste(editor: Editor): void {
  if (!clipboard) {
    editor.notify('El portapapeles está vacío');
    return;
  }
  const copy = cloneFloating(clipboard);
  // Keep at least part of the paste on the canvas (e.g. copied from a bigger project).
  copy.x = Math.max(1 - copy.image.width, Math.min(editor.project.width - 1, copy.x));
  copy.y = Math.max(1 - copy.image.height, Math.min(editor.project.height - 1, copy.y));
  if (editor.startFloating(copy, 'Pegar') && editor.tool !== 'select' && editor.tool !== 'move') {
    editor.setTool('select');
  }
}

/** Clears the selected pixels (or throws away floating pixels). */
export function deleteSelection(editor: Editor, label = 'Borrar selección', wholeLayerIfNone = false): void {
  if (!editor.floating && !editor.selection && !wholeLayerIfNone) {
    editor.notify('No hay selección: usa la goma o selecciona primero');
    return;
  }
  if (editor.floating) {
    editor.floating = { ...editor.floating, label };
    editor.dropFloating(true);
    editor.setSelection(null);
    return;
  }
  const cel = editor.editableCel();
  if (!cel) return;
  const recorder = new PixelRecorder(cel);
  const total = cel.width * cel.height;
  for (let i = 0; i < total; i++) if (editor.inSelection(i)) recorder.setIndex(i, 0);
  editor.commit(recorder.commit(label));
  editor.emit('pixels');
}

/**
 * Flips or rotates the floating pixels or the selection. With nothing
 * selected it transforms the whole layer and applies it at once.
 */
export function transformSelection(editor: Editor, transform: 'flip-x' | 'flip-y' | 'rotate-cw' | 'rotate-ccw'): void {
  const labels = {
    'flip-x': 'Voltear horizontal',
    'flip-y': 'Voltear vertical',
    'rotate-cw': 'Rotar 90° derecha',
    'rotate-ccw': 'Rotar 90° izquierda',
  };
  const wholeLayer = !editor.floating && !editor.selection;
  if (wholeLayer) {
    const cel = editor.editableCel();
    if (!cel) return;
    editor.selection = selectAll(cel.width, cel.height);
  }
  if (!editor.liftSelection(labels[transform]) || !editor.floating) {
    if (wholeLayer) editor.selection = null;
    return;
  }
  const image = editor.floating.image;
  editor.updateFloating(
    transform === 'flip-x'
      ? flipFloating(image, 'x')
      : transform === 'flip-y'
        ? flipFloating(image, 'y')
        : rotateFloating(image, transform === 'rotate-cw' ? 1 : -1),
  );
  if (wholeLayer) {
    editor.dropFloating();
    editor.setSelection(null);
  }
}

export function selectAllPixels(editor: Editor): void {
  editor.setSelection(selectAll(editor.project.width, editor.project.height));
}

/** Escape: drops floating pixels first; a second press clears the selection. */
export function escapeSelection(editor: Editor): void {
  if (editor.selectionPreview) {
    // An unfinished lasso polygon.
    editor.selectionPreview = null;
    editor.emit('region');
  } else if (editor.floating) editor.dropFloating();
  else editor.setSelection(null);
}

/** Makes a custom brush from the selected pixels (or floating pixels), saves it and switches to the pencil. */
export function brushFromSelection(editor: Editor): void {
  const floating = editor.floating?.image;
  const cel = editor.activeCel;
  const brush = floating
    ? brushFromPixels(floating.image.data, floating.image.width, floating.image.height, floating.mask)
    : cel && editor.selection
      ? brushFromPixels(cel.data, cel.width, cel.height, editor.selection.mask)
      : null;
  if (!brush) {
    editor.notify(
      editor.selection || floating
        ? `Selecciona píxeles dibujados, en un área de hasta ${MAX_CUSTOM_BRUSH}x${MAX_CUSTOM_BRUSH}`
        : 'Primero selecciona la forma del pincel',
    );
    return;
  }
  editor.customBrush = saveBrush(brush);
  editor.setTool('pencil');
  editor.notify(`Pincel de ${brush.width}x${brush.height} creado y guardado en el navegador`);
}
