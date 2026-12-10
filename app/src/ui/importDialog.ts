import {
  decodeGif,
  decodePng,
  gridCells,
  importAsLayer,
  MAX_CANVAS_SIZE,
  projectFromFrames,
  projectFromZip,
  purePngCodec,
  sliceSpritesheet,
  type Cel,
  type Project,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import { pickFile } from '../platform/files';
import { el } from './dom';

/** Largest image or GIF file accepted. */
const MAX_IMPORT_BYTES = 64 * 1024 * 1024;
const MAX_ZIP_BYTES = 128 * 1024 * 1024;

type Mode = 'project' | 'layer' | 'sheet';

const baseName = (fileName: string): string => fileName.replace(/\.[^.]+$/, '') || 'Importado';

/**
 * PNG decoding: the exact pure decoder first; the browser for what it does not
 * cover (interlaced PNGs). The browser path may round semi-transparent colors.
 */
async function decodeImage(file: File, bytes: Uint8Array): Promise<Cel> {
  try {
    return decodePng(bytes);
  } catch (error) {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      throw error;
    }
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw error;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return { width: canvas.width, height: canvas.height, data: new Uint8ClampedArray(data) };
  }
}

/**
 * "Importar": a PNG as a new project, as a layer or cut as a spritesheet;
 * an animated GIF as frames; or a pixproj .zip.
 */
export function createImportDialog(
  editor: Editor,
  openProject: (project: Project) => void,
  confirmDiscard: () => boolean,
): { open: () => Promise<void> } {
  const modeInputs = (['project', 'layer', 'sheet'] as Mode[]).map((value) =>
    el('input', { type: 'radio', name: 'import-mode', value }),
  );
  const [asProject, asLayer, asSheet] = modeInputs;
  const number = (label: string, min: number, max: number): HTMLInputElement =>
    el('input', { type: 'number', min, max, step: 1, 'aria-label': label });
  const cellW = number('Ancho de celda', 1, MAX_CANVAS_SIZE);
  const cellH = number('Alto de celda', 1, MAX_CANVAS_SIZE);
  const margin = number('Margen', 0, 256);
  const spacing = number('Separación', 0, 256);
  const skipEmpty = el('input', { type: 'checkbox', checked: true });
  const preview = el('canvas', { class: 'export-preview', width: 300, height: 200 });
  const info = el('p', { class: 'hint', 'aria-live': 'polite' });
  const cancel = el('button', { type: 'button', class: 'text-button' }, 'Cancelar');
  const accept = el('button', { type: 'submit', class: 'text-button primary' }, 'Importar');
  const title = el('h2', {}, 'Importar imagen');
  const sheetRows = el(
    'div',
    {},
    el(
      'div',
      { class: 'field-row' },
      el('label', { class: 'field' }, 'Celda: ancho', cellW),
      el('label', { class: 'field' }, 'alto', cellH),
    ),
    el(
      'div',
      { class: 'field-row' },
      el('label', { class: 'field' }, 'Margen (px)', margin),
      el('label', { class: 'field' }, 'Separación (px)', spacing),
    ),
    el('label', { class: 'option-row check' }, skipEmpty, ' Saltar celdas vacías'),
  );
  const form = el(
    'form',
    { method: 'dialog' },
    title,
    el(
      'fieldset',
      { class: 'option-group' },
      el('legend', {}, 'Importar como'),
      el('label', { class: 'option-row check' }, asProject ?? '', ' Proyecto nuevo'),
      el('label', { class: 'option-row check' }, asLayer ?? '', ' Capa nueva en el frame actual'),
      el('label', { class: 'option-row check' }, asSheet ?? '', ' Spritesheet: un frame por celda'),
    ),
    sheetRows,
    preview,
    info,
    el('div', { class: 'dialog-actions' }, cancel, accept),
  );
  const dialog = el('dialog', { class: 'dialog dialog-wide', 'aria-label': 'Importar imagen' }, form);
  document.body.append(dialog);

  let image: Cel | null = null;
  let name = '';
  const mode = (): Mode => (modeInputs.find((i) => i.checked)?.value as Mode | undefined) ?? 'project';
  const grid = () => ({
    cellWidth: Math.floor(Number(cellW.value)),
    cellHeight: Math.floor(Number(cellH.value)),
    margin: Math.max(0, Math.floor(Number(margin.value) || 0)),
    spacing: Math.max(0, Math.floor(Number(spacing.value) || 0)),
  });

  /** The image with the cells outlined, scaled to fit the preview. */
  const refresh = (): void => {
    if (!image) return;
    const m = mode();
    sheetRows.hidden = m !== 'sheet';
    const ctx = preview.getContext('2d');
    if (!ctx) return;
    const { width: pw, height: ph } = preview;
    ctx.clearRect(0, 0, pw, ph);
    const fit = Math.min(pw / image.width, ph / image.height);
    const zoom = fit >= 1 ? Math.floor(fit) : fit;
    const ox = Math.floor((pw - image.width * zoom) / 2);
    const oy = Math.floor((ph - image.height * zoom) / 2);
    const source = document.createElement('canvas');
    source.width = image.width;
    source.height = image.height;
    source
      .getContext('2d')
      ?.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, ox, oy, image.width * zoom, image.height * zoom);
    accept.disabled = false;

    const { width: w, height: h } = editor.project;
    if (m === 'project') {
      const tooBig = image.width > MAX_CANVAS_SIZE || image.height > MAX_CANVAS_SIZE;
      info.textContent = tooBig
        ? `La imagen es de ${image.width}x${image.height}; el lienzo admite hasta ${MAX_CANVAS_SIZE} por lado. Prueba como spritesheet.`
        : `Proyecto nuevo de ${image.width}x${image.height} con una capa.`;
      accept.disabled = tooBig;
    } else if (m === 'layer') {
      const cut = image.width > w || image.height > h;
      info.textContent = cut
        ? `La imagen (${image.width}x${image.height}) es más grande que el lienzo (${w}x${h}): se recorta desde arriba a la izquierda.`
        : `Se agrega como capa "${name}" en el frame ${editor.frameIndex + 1}, arriba a la izquierda.`;
    } else {
      try {
        const g = grid();
        const cells = gridCells(image.width, image.height, g);
        ctx.strokeStyle = 'rgba(255, 64, 160, 0.9)';
        ctx.lineWidth = 1;
        for (const c of cells) {
          ctx.strokeRect(ox + c.x * zoom + 0.5, oy + c.y * zoom + 0.5, g.cellWidth * zoom - 1, g.cellHeight * zoom - 1);
        }
        const frames = sliceSpritesheet(image, g, skipEmpty.checked).length;
        info.textContent =
          frames === 0
            ? 'No entra ninguna celda con esos valores.'
            : `${cells.length} celdas de ${g.cellWidth}x${g.cellHeight}; se crean ${frames} frames en un proyecto nuevo.`;
        accept.disabled = frames === 0 || g.cellWidth > MAX_CANVAS_SIZE || g.cellHeight > MAX_CANVAS_SIZE;
      } catch (error) {
        info.textContent = error instanceof Error ? error.message : String(error);
        accept.disabled = true;
      }
    }
  };
  for (const input of [...modeInputs, cellW, cellH, margin, spacing, skipEmpty]) {
    input.addEventListener('input', refresh);
    input.addEventListener('change', refresh);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!image) return;
    const m = mode();
    try {
      if (m === 'layer') {
        const index = editor.project.layers.findIndex((l) => l.id === editor.activeLayerId);
        const { command, layerId, cropped } = importAsLayer(editor.project, image, editor.frameIndex, index + 1, name);
        editor.run(command);
        editor.selectLayer(layerId);
        editor.notify(cropped ? 'Imagen importada como capa (recortada al lienzo)' : 'Imagen importada como capa');
      } else {
        if (!confirmDiscard()) return;
        const cels = m === 'sheet' ? sliceSpritesheet(image, grid(), skipEmpty.checked) : [image];
        openProject(
          projectFromFrames(
            name,
            cels.map((cel) => ({ cel })),
          ),
        );
        editor.notify(m === 'sheet' ? `Spritesheet importado: ${cels.length} frames` : 'Imagen importada');
      }
      dialog.close();
    } catch (error) {
      info.textContent = `No se pudo importar: ${error instanceof Error ? error.message : String(error)}`;
    }
  });
  cancel.addEventListener('click', () => dialog.close());

  const fail = (error: unknown): void => {
    alert(`No se pudo importar.\n\n${error instanceof Error ? error.message : String(error)}`);
  };

  return {
    async open() {
      const file = await pickFile('.png,.gif,.zip,image/png,image/gif,application/zip');
      if (!file) return;
      const lower = file.name.toLowerCase();
      const limit = lower.endsWith('.zip') ? MAX_ZIP_BYTES : MAX_IMPORT_BYTES;
      if (file.size > limit) {
        fail(new Error(`El archivo es demasiado grande (máximo ${limit / 1024 / 1024} MB)`));
        return;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (lower.endsWith('.zip')) {
          if (!confirmDiscard()) return;
          openProject(projectFromZip(bytes, purePngCodec));
          return;
        }
        if (lower.endsWith('.gif') || file.type === 'image/gif') {
          const gif = decodeGif(bytes);
          if (!confirmDiscard()) return;
          openProject(
            projectFromFrames(
              baseName(file.name),
              gif.frames.map((f) => ({ cel: f.cel, duration: f.delay })),
            ),
          );
          editor.notify(`GIF importado: ${gif.frames.length} frames`);
          return;
        }
        image = await decodeImage(file, bytes);
        name = baseName(file.name);
        title.textContent = `Importar ${file.name} (${image.width}x${image.height})`;
        // Start from a guess: a whole-number grid of canvas-sized cells when it fits.
        const { width: w, height: h } = editor.project;
        const fitsGrid = image.width % w === 0 && image.height % h === 0;
        cellW.value = String(fitsGrid ? w : Math.min(image.width, MAX_CANVAS_SIZE));
        cellH.value = String(fitsGrid ? h : Math.min(image.height, MAX_CANVAS_SIZE));
        margin.value = '0';
        spacing.value = '0';
        const big = image.width > MAX_CANVAS_SIZE || image.height > MAX_CANVAS_SIZE;
        const start: Mode = big ? 'sheet' : 'project';
        for (const input of modeInputs) input.checked = input.value === start;
        dialog.showModal();
        refresh();
      } catch (error) {
        fail(error);
      }
    },
  };
}
