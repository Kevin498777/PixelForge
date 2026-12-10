import {
  buildSpritesheet,
  encodeGif,
  encodePng,
  exportFramePng,
  exportPngSequence,
  fullRange,
  hexToPacked,
  MAX_EXPORT_SCALE,
  playSequence,
  projectToZip,
  purePngCodec,
  renderFrame,
  sequenceFileNames,
  type Cel,
  type SheetLayout,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import { download, safeName, saveFiles } from '../platform/files';
import { isNative } from '../platform/native';
import { el } from './dom';

type Format = 'png' | 'sheet' | 'gif' | 'sequence' | 'project';

interface ExportSettings {
  format: Format;
  scale: number;
  transparent: boolean;
  background: string;
  layout: SheetLayout;
  columns: number;
  padding: number;
  loop: boolean;
}

const KEY = 'pixelforge.export';
const DEFAULTS: ExportSettings = {
  format: 'png',
  scale: 4,
  transparent: true,
  background: '#ffffff',
  layout: 'horizontal',
  columns: 4,
  padding: 0,
  loop: true,
};

/** Last settings used, so the dialog opens as it was left. Bad or missing values fall back to defaults. */
function loadSettings(): ExportSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ExportSettings>;
    const s = { ...DEFAULTS, ...stored };
    const formats: Format[] = ['png', 'sheet', 'gif', 'sequence', 'project'];
    const layouts: SheetLayout[] = ['horizontal', 'vertical', 'grid'];
    return {
      format: formats.includes(s.format) ? s.format : DEFAULTS.format,
      scale: Number.isInteger(s.scale) && s.scale >= 1 && s.scale <= MAX_EXPORT_SCALE ? s.scale : DEFAULTS.scale,
      transparent: typeof s.transparent === 'boolean' ? s.transparent : DEFAULTS.transparent,
      background: /^#[0-9a-f]{6}$/i.test(s.background) ? s.background : DEFAULTS.background,
      layout: layouts.includes(s.layout) ? s.layout : DEFAULTS.layout,
      columns: Number.isInteger(s.columns) && s.columns >= 1 && s.columns <= 256 ? s.columns : DEFAULTS.columns,
      padding: Number.isInteger(s.padding) && s.padding >= 0 && s.padding <= 64 ? s.padding : DEFAULTS.padding,
      loop: typeof s.loop === 'boolean' ? s.loop : DEFAULTS.loop,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

const PREVIEW_W = 300;
const PREVIEW_H = 200;

/**
 * "Exportar": PNG of the current frame, spritesheet + JSON, animated GIF or a
 * .zip of PNGs, with a preview of the result. Remembers its settings.
 */
export function createExportDialog(editor: Editor, openVideo: () => void): { open: () => void } {
  const select = (label: string, options: [string, string][]): HTMLSelectElement => {
    const s = el('select', { 'aria-label': label });
    for (const [value, text] of options) s.append(el('option', { value }, text));
    return s;
  };
  const format = select('Formato', [
    ['png', 'PNG del frame actual'],
    ['sheet', 'Spritesheet PNG + JSON'],
    ['gif', 'GIF animado'],
    ['sequence', 'Secuencia de PNG (.zip)'],
    ['project', 'Proyecto completo (.pixproj.zip)'],
  ]);
  const range = el('select', { 'aria-label': 'Frames' });
  const scale = select(
    'Escala',
    Array.from({ length: MAX_EXPORT_SCALE }, (_, i): [string, string] => [String(i + 1), `x${i + 1}`]),
  );
  const transparent = el('input', { type: 'checkbox' });
  const background = el('input', { type: 'color', 'aria-label': 'Color de fondo' });
  const layout = select('Orientación', [
    ['horizontal', 'Horizontal'],
    ['vertical', 'Vertical'],
    ['grid', 'Cuadrícula'],
  ]);
  const columns = el('input', { type: 'number', min: 1, max: 256, step: 1, 'aria-label': 'Columnas' });
  const padding = el('input', { type: 'number', min: 0, max: 64, step: 1, 'aria-label': 'Separación' });
  const loop = el('input', { type: 'checkbox' });
  const preview = el('canvas', { class: 'export-preview', width: PREVIEW_W, height: PREVIEW_H });
  const info = el('p', { class: 'hint', 'aria-live': 'polite' });
  const video = el('button', { type: 'button', class: 'text-button' }, 'Video WebM…');
  const cancel = el('button', { type: 'button', class: 'text-button' }, 'Cerrar');
  const save = el('button', { type: 'submit', class: 'text-button primary' }, 'Exportar');

  const rangeRow = el('label', { class: 'field' }, 'Frames', range);
  let imageRow: HTMLElement;
  const sheetRow = el(
    'div',
    { class: 'field-row' },
    el('label', { class: 'field' }, 'Orientación', layout),
    el('label', { class: 'field' }, 'Columnas', columns),
    el('label', { class: 'field' }, 'Separación (px)', padding),
  );
  const loopRow = el('label', { class: 'option-row check' }, loop, ' Repetir en bucle');
  const form = el(
    'form',
    { method: 'dialog' },
    el('h2', {}, 'Exportar'),
    el('label', { class: 'field' }, 'Formato', format),
    rangeRow,
    (imageRow = el(
      'div',
      { class: 'field-row' },
      el('label', { class: 'field' }, 'Escala', scale),
      el(
        'div',
        { class: 'field' },
        'Fondo',
        el(
          'div',
          { class: 'option-row' },
          el('label', { class: 'check-inline' }, transparent, ' Transparente'),
          background,
        ),
      ),
    )),
    sheetRow,
    loopRow,
    preview,
    info,
    el('div', { class: 'dialog-actions' }, video, cancel, save),
  );
  const dialog = el('dialog', { class: 'dialog dialog-wide', 'aria-label': 'Exportar' }, form);
  document.body.append(dialog);

  const settings = (): ExportSettings => ({
    format: format.value as Format,
    scale: Number(scale.value),
    transparent: transparent.checked,
    background: background.value,
    layout: layout.value as SheetLayout,
    columns: Math.max(1, Math.floor(Number(columns.value) || 1)),
    padding: Math.max(0, Math.floor(Number(padding.value) || 0)),
    loop: loop.checked,
  });
  const backgroundColor = (s: ExportSettings): number | null =>
    s.transparent ? null : hexToPacked(`${s.background.toUpperCase()}FF`);

  /** Frame indices to export, in play order (a tag plays in its direction). */
  const frames = (): number[] => {
    const project = editor.project;
    if (range.value === 'all') return playSequence(fullRange(project)).filter((f) => f < project.frames.length);
    const tag = project.tags[Number(range.value)];
    return tag ? playSequence({ from: tag.from, to: tag.to, direction: tag.direction }) : [editor.frameIndex];
  };

  let animation = 0;
  const showOnPreview = (cel: Cel): void => {
    const ctx = preview.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
    const fit = Math.min(PREVIEW_W / cel.width, PREVIEW_H / cel.height);
    const zoom = fit >= 1 ? Math.floor(fit) : fit;
    const w = cel.width * zoom;
    const h = cel.height * zoom;
    const source = document.createElement('canvas');
    source.width = cel.width;
    source.height = cel.height;
    source.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(cel.data), cel.width, cel.height), 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, (PREVIEW_W - w) / 2, (PREVIEW_H - h) / 2, w, h);
  };

  const refresh = (): void => {
    window.clearTimeout(animation);
    const s = settings();
    const project = editor.project;
    rangeRow.hidden = s.format === 'png' || s.format === 'project';
    imageRow.hidden = s.format === 'project';
    sheetRow.hidden = s.format !== 'sheet';
    columns.disabled = s.layout !== 'grid';
    loopRow.hidden = s.format !== 'gif';
    background.disabled = s.transparent;
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      // Storage full or blocked: the settings just are not remembered.
    }
    try {
      if (s.format === 'project') {
        showOnPreview(renderFrame(project, editor.frameIndex, { scale: 1, background: null }));
        info.textContent = `Todo el proyecto (capas, frames, tags y paleta) en un .zip que se abre con Abrir, aquí o en otro equipo.${
          isNative() ? ' Se abre el menú Compartir: elige Drive, Archivos u otra app.' : ''
        }`;
        return;
      }
      const list = s.format === 'png' ? [editor.frameIndex] : frames();
      const w = project.width * s.scale;
      const h = project.height * s.scale;
      if (s.format === 'sheet') {
        const { image } = buildSpritesheet(project, list, { ...s, background: backgroundColor(s) }, 'preview.png');
        showOnPreview(image);
        info.textContent = `${image.width}x${image.height} px, ${list.length} frames. Se descargan el PNG y el JSON (formato Aseprite).`;
        return;
      }
      const options = { scale: Math.min(s.scale, 4), background: backgroundColor(s) };
      if (s.format === 'png') {
        showOnPreview(renderFrame(project, editor.frameIndex, options));
        info.textContent = `${w}x${h} px, frame ${editor.frameIndex + 1}.`;
        return;
      }
      // GIF and sequence: the preview plays the frames with their durations.
      let k = 0;
      const step = (): void => {
        const index = list[k % list.length] ?? 0;
        showOnPreview(renderFrame(project, index, options));
        k++;
        if (dialog.open && list.length > 1) animation = window.setTimeout(step, project.frames[index]?.duration ?? 100);
      };
      step();
      info.textContent =
        s.format === 'gif'
          ? `${w}x${h} px, ${list.length} frames. GIF guarda la duración en centésimas (se redondea a 10 ms) y sin semitransparencia: lo semitransparente queda opaco o transparente.`
          : `${list.length} archivos de ${w}x${h} px: ${sequenceFileNames(project, list).slice(0, 3).join(', ')}${list.length > 3 ? '…' : ''}`;
    } catch (error) {
      info.textContent = error instanceof Error ? error.message : String(error);
    }
  };
  for (const input of [format, range, scale, transparent, background, layout, columns, padding, loop]) {
    input.addEventListener('input', refresh);
    input.addEventListener('change', refresh);
  }

  const run = (): void => {
    const s = settings();
    const project = editor.project;
    const base = safeName(project.name);
    const tag = range.value === 'all' ? undefined : project.tags[Number(range.value)];
    const name = s.format !== 'png' && tag ? `${base}-${safeName(tag.name, 'tag')}` : base;
    const bg = backgroundColor(s);
    if (s.format === 'png') {
      download(
        exportFramePng(project, editor.frameIndex, { scale: s.scale, background: bg }),
        `${name}.png`,
        'image/png',
      );
    } else if (s.format === 'sheet') {
      const { image, json } = buildSpritesheet(project, frames(), { ...s, background: bg }, `${name}.png`);
      void saveFiles([
        { content: encodePng(image), name: `${name}.png`, type: 'image/png' },
        { content: JSON.stringify(json, null, 2), name: `${name}.json`, type: 'application/json' },
      ]);
    } else if (s.format === 'gif') {
      const gifFrames = frames().map((index) => ({
        cel: renderFrame(project, index, { scale: s.scale, background: bg }),
        delay: project.frames[index]?.duration ?? 100,
      }));
      download(encodeGif(gifFrames, { repeat: s.loop ? 0 : -1 }), `${name}.gif`, 'image/gif');
    } else if (s.format === 'project') {
      download(projectToZip(project, purePngCodec), `${base}.pixproj.zip`, 'application/zip');
    } else {
      download(
        exportPngSequence(project, frames(), { scale: s.scale, background: bg }),
        `${name}-png.zip`,
        'application/zip',
      );
    }
    editor.notify(`Exportado: ${name}`);
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      run();
      dialog.close();
    } catch (error) {
      info.textContent = `No se pudo exportar: ${error instanceof Error ? error.message : String(error)}`;
    }
  });
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => window.clearTimeout(animation));
  video.addEventListener('click', () => {
    dialog.close();
    openVideo();
  });

  return {
    open() {
      const project = editor.project;
      range.replaceChildren(
        el('option', { value: 'all' }, `Toda la animación (${project.frames.length} frames)`),
        ...project.tags.map((t, i) => el('option', { value: i }, `Tag "${t.name}" (${t.from + 1} a ${t.to + 1})`)),
      );
      const s = loadSettings();
      format.value = s.format;
      scale.value = String(s.scale);
      transparent.checked = s.transparent;
      background.value = s.background;
      layout.value = s.layout;
      columns.value = String(s.columns);
      padding.value = String(s.padding);
      loop.checked = s.loop;
      dialog.showModal();
      refresh();
    },
  };
}
