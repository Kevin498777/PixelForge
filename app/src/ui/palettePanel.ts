import {
  colorRamp,
  extractPalette,
  hexToPacked,
  makeCommand,
  packedToHex,
  parseGpl,
  parseHexPalette,
  PRESET_PALETTES,
  replaceColor,
  setPalette,
  toGpl,
  toHexPalette,
  type Palette,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import { download, pickFile, safeName } from '../platform/files';
import { deleteSavedPalette, loadSavedPalettes, savePalette } from '../platform/paletteStore';
import { el, iconButton, swatchBackground } from './dom';
import { enableDragReorder } from './dragReorder';
import { ICONS } from './icons';

/** Palette files bigger than this are refused before reading them. */
const MAX_PALETTE_FILE_BYTES = 256 * 1024;

/**
 * Palette manager: the project palette (saved in project.json), presets,
 * palettes saved in this browser, files (.gpl and .hex), extraction from
 * the image, global color replacement and color ramps.
 */
export function mountPalettePanel(container: HTMLElement, editor: Editor): void {
  let selected: number | null = null;
  let saved = loadSavedPalettes();
  const palette = (): string[] => editor.project.palette;
  const apply = (colors: string[], message?: string): void => {
    // A whole new palette (load, import, extract) has no "selected" color yet.
    if (message) selected = null;
    editor.run(setPalette(editor.project, colors));
    if (message) editor.notify(message);
  };

  // --- Load / save ---------------------------------------------------------------
  const source = el('select', { 'aria-label': 'Cargar paleta', title: 'Cargar una paleta en el proyecto' });
  const removeSaved = iconButton('Borrar la paleta guardada elegida', null, ICONS['trash'] ?? '', () => {
    const name = source.value.startsWith('saved:') ? source.value.slice(6) : null;
    if (!name || !confirm(`¿Borrar la paleta guardada "${name}" de este navegador?`)) return;
    saved = deleteSavedPalette(name);
    renderSources();
  });
  const findSource = (value: string): Palette | undefined => {
    if (value.startsWith('preset:')) return PRESET_PALETTES.find((p) => p.name === value.slice(7));
    if (value.startsWith('saved:')) return saved.find((p) => p.name === value.slice(6));
    return undefined;
  };
  source.addEventListener('change', () => {
    const chosen = findSource(source.value);
    removeSaved.disabled = !source.value.startsWith('saved:');
    if (!chosen) return;
    if (palette().length > 0 && !confirm(`¿Cambiar la paleta del proyecto por "${chosen.name}"?`)) return;
    apply(chosen.colors, `Paleta "${chosen.name}" cargada`);
  });
  const renderSources = (): void => {
    const presets = el('optgroup', { label: 'Predefinidas' });
    for (const p of PRESET_PALETTES) presets.append(el('option', { value: `preset:${p.name}` }, p.name));
    const mine = el('optgroup', { label: 'Guardadas en este navegador' });
    for (const p of saved) mine.append(el('option', { value: `saved:${p.name}` }, p.name));
    source.replaceChildren(el('option', { value: '' }, 'Cargar paleta…'), presets, ...(saved.length ? [mine] : []));
    source.value = '';
    removeSaved.disabled = true;
  };

  // --- Actions on the project palette ------------------------------------------------
  const replaceInDrawing = el('input', { type: 'checkbox', checked: true });
  const onlyActiveLayer = el('input', { type: 'checkbox' });

  const add = iconButton('Agregar el color primario', null, ICONS['plus'] ?? '', () => {
    const hex = packedToHex(editor.primary);
    if (palette().includes(hex)) {
      editor.notify('Ese color ya está en la paleta');
      return;
    }
    apply([...palette(), hex]);
    selected = palette().length - 1;
    render();
  });
  const remove = iconButton('Quitar el color elegido', null, ICONS['minus'] ?? '', () => {
    if (selected === null) return;
    apply(palette().filter((_, i) => i !== selected));
    selected = null;
    render();
  });
  const replace = iconButton('Reemplazar el color elegido por el primario', null, ICONS['replace'] ?? '', () => {
    if (selected === null) return;
    const before = palette()[selected];
    const after = packedToHex(editor.primary);
    if (!before || before === after) return;
    const colors = palette().map((c, i) => (i === selected ? after : c));
    const paletteCommand = setPalette(editor.project, colors);
    // replaceColor returns its change applied; take it back so one combined command applies both.
    const pixels = replaceInDrawing.checked
      ? replaceColor(
          editor.project,
          hexToPacked(before),
          hexToPacked(after),
          onlyActiveLayer.checked ? editor.activeLayerId : undefined,
        )
      : null;
    pixels?.undo();
    editor.run(
      makeCommand(
        'Reemplazar color',
        () => {
          paletteCommand?.redo();
          pixels?.redo();
        },
        () => {
          pixels?.undo();
          paletteCommand?.undo();
        },
      ),
    );
    editor.notify(pixels ? 'Color reemplazado en la paleta y en el dibujo' : 'Color reemplazado en la paleta');
  });
  const extract = iconButton('Extraer la paleta de la imagen', null, ICONS['extract'] ?? '', () => {
    const colors = extractPalette(editor.project);
    if (colors.length === 0) {
      editor.notify('La imagen no tiene colores todavía');
      return;
    }
    if (palette().length > 0 && !confirm(`¿Cambiar la paleta por los ${colors.length} colores de la imagen?`)) return;
    apply(colors, `${colors.length} colores extraídos`);
  });
  const save = iconButton('Guardar la paleta en este navegador', null, ICONS['save'] ?? '', () => {
    if (palette().length === 0) return;
    const name = prompt('Nombre de la paleta', editor.project.name)?.trim();
    if (!name) return;
    saved = savePalette({ name, colors: palette() });
    renderSources();
    editor.notify(`Paleta "${name}" guardada`);
  });
  const importButton = iconButton('Importar paleta (.gpl o .hex)', null, ICONS['upload'] ?? '', () => {
    void (async () => {
      const file = await pickFile('.gpl,.hex,.txt');
      if (!file) return;
      try {
        if (file.size > MAX_PALETTE_FILE_BYTES) throw new Error('El archivo es demasiado grande para ser una paleta');
        const text = await file.text();
        const baseName = file.name.replace(/\.[^.]+$/, '');
        const imported = /\.gpl$/i.test(file.name) ? parseGpl(text, baseName) : parseHexPalette(text, baseName);
        apply(imported.colors, `Paleta "${imported.name}" importada (${imported.colors.length} colores)`);
      } catch (error) {
        alert(`No se pudo importar la paleta.\n\n${error instanceof Error ? error.message : String(error)}`);
      }
    })();
  });
  const exportAs = (format: 'gpl' | 'hex'): void => {
    if (palette().length === 0) return;
    const current = { name: editor.project.name, colors: palette() };
    const text = format === 'gpl' ? toGpl(current) : toHexPalette(current);
    download(text, `${safeName(editor.project.name, 'paleta')}.${format}`, 'text/plain');
  };
  const exportGpl = el(
    'button',
    { type: 'button', class: 'text-button', title: 'Exportar como .gpl (GIMP, Aseprite)' },
    '.gpl',
  );
  const exportHex = el(
    'button',
    { type: 'button', class: 'text-button', title: 'Exportar como .hex (Lospec)' },
    '.hex',
  );
  exportGpl.addEventListener('click', () => exportAs('gpl'));
  exportHex.addEventListener('click', () => exportAs('hex'));

  const grid = el('div', { class: 'palette', role: 'list', 'aria-label': 'Paleta del proyecto' });
  const emptyHint = el('p', { class: 'hint' }, 'Paleta vacía: carga una, extráela de la imagen o agrega colores.');

  // --- Ramp -------------------------------------------------------------------------
  const rampSteps = el('input', {
    type: 'number',
    class: 'small-number',
    min: 1,
    max: 4,
    value: 2,
    'aria-label': 'Tonos por lado',
  });
  const rampHue = el('input', { type: 'checkbox' });
  const rampRow = el('div', { class: 'ramp', role: 'list', 'aria-label': 'Rampa del color primario' });
  let ramp: string[] = [];
  /** True while a ramp shade is being picked, so the ramp keeps its base color. */
  let pickingFromRamp = false;
  const addRamp = el(
    'button',
    { type: 'button', class: 'text-button', title: 'Agregar la rampa a la paleta' },
    'Agregar a la paleta',
  );
  addRamp.addEventListener('click', () => {
    const missing = ramp.filter((c) => !palette().includes(c));
    if (missing.length > 0) apply([...palette(), ...missing], `${missing.length} tonos agregados`);
  });
  rampSteps.addEventListener('change', () => renderRamp());
  rampHue.addEventListener('change', () => renderRamp());

  container.append(
    el('h2', {}, 'Paleta'),
    el('div', { class: 'option-row' }, source, removeSaved),
    grid,
    emptyHint,
    el('div', { class: 'button-row' }, add, remove, replace, extract, save, importButton, exportGpl, exportHex),
    el(
      'label',
      { class: 'option-row check', title: 'Al reemplazar, cambia también los píxeles de ese color' },
      replaceInDrawing,
      ' Reemplazar también en el dibujo',
    ),
    el('label', { class: 'option-row check' }, onlyActiveLayer, ' Solo en la capa activa'),
    el('h2', {}, 'Rampa'),
    el(
      'div',
      { class: 'option-row' },
      'Tonos ',
      rampSteps,
      el('label', { class: 'check-inline' }, rampHue, ' Variar matiz'),
    ),
    rampRow,
    addRamp,
  );

  const swatch = (hex: string, title: string): HTMLButtonElement => {
    const button = el('button', { type: 'button', class: 'swatch', role: 'listitem', title, 'aria-label': hex });
    button.style.background = swatchBackground(hex);
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      editor.setColor('secondary', hexToPacked(hex));
    });
    return button;
  };

  const render = (): void => {
    const colors = palette();
    if (selected !== null && selected >= colors.length) selected = null;
    const items = colors.map((hex, i) => {
      const button = swatch(hex, `${hex} (clic: primario, clic derecho: secundario, arrastrar: mover)`);
      button.classList.toggle('selected', i === selected);
      button.addEventListener('click', () => {
        selected = i;
        editor.setColor('primary', hexToPacked(hex));
        render();
      });
      return button;
    });
    items.forEach((item, i) =>
      enableDragReorder({
        handle: item,
        items: () => items,
        index: i,
        axis: 'grid',
        onDrop: (from, to) => {
          const next = [...palette()];
          const [moved] = next.splice(from, 1);
          if (moved) next.splice(to, 0, moved);
          selected = to;
          apply(next);
        },
      }),
    );
    grid.replaceChildren(...items);
    emptyHint.hidden = colors.length > 0;
    remove.disabled = selected === null;
    replace.disabled = selected === null;
    for (const b of [save, exportGpl, exportHex]) b.disabled = colors.length === 0;
  };

  const renderRamp = (): void => {
    const steps = Math.max(1, Math.min(4, Math.round(Number(rampSteps.value)) || 2));
    ramp = colorRamp(packedToHex(editor.primary), steps, rampHue.checked);
    rampRow.replaceChildren(
      ...ramp.map((hex) => {
        const button = swatch(hex, `${hex} (clic: usar como primario)`);
        button.addEventListener('click', () => {
          pickingFromRamp = true;
          editor.setColor('primary', hexToPacked(hex));
          pickingFromRamp = false;
        });
        return button;
      }),
    );
  };

  editor.subscribe((kind) => {
    if (kind === 'project') selected = null;
    if (kind === 'structure' || kind === 'project') render();
    if (kind === 'colors' && !pickingFromRamp) renderRamp();
  });
  renderSources();
  render();
  renderRamp();
}
