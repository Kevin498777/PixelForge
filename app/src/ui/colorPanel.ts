import { hexToPacked, packedToHex } from '@pixelforge/core';
import { parseHexInput, QUICK_PALETTE } from '../colorInput';
import type { ColorSlot, Editor } from '../editor';
import { el, iconButton, swatchBackground } from './dom';
import { ICONS } from './icons';

/**
 * Right panel: primary and secondary colors, editor for the selected one
 * (picker, hex and alpha) and the quick palette.
 */
export function mountColorPanel(container: HTMLElement, editor: Editor): void {
  const slotButton = (slot: ColorSlot, label: string): HTMLButtonElement => {
    const button = el('button', { type: 'button', class: `slot slot-${slot}`, title: label, 'aria-label': label });
    button.addEventListener('click', () => {
      editor.activeSlot = slot;
      editor.emit('colors');
    });
    return button;
  };
  const primary = slotButton('primary', 'Color primario (clic izquierdo)');
  const secondary = slotButton('secondary', 'Color secundario (clic derecho)');
  const swap = iconButton('Intercambiar colores', 'X', ICONS['swap'] ?? '', () => editor.swapColors());

  const picker = el('input', { type: 'color', 'aria-label': 'Elegir color' });
  const hex = el('input', {
    type: 'text',
    class: 'hex-input',
    maxlength: 9,
    spellcheck: false,
    'aria-label': 'Color hexadecimal',
  });
  const alpha = el('input', { type: 'range', min: 0, max: 255, step: 1, 'aria-label': 'Alfa' });
  const alphaValue = el('output', { class: 'alpha-value' });

  const current = (): number => editor.colorFor(editor.activeSlot);
  const alphaOf = (color: number): number => color & 255;

  picker.addEventListener('input', () => {
    editor.setColor(
      editor.activeSlot,
      hexToPacked(`${picker.value}${alphaOf(current()).toString(16).padStart(2, '0')}`),
    );
  });
  hex.addEventListener('change', () => {
    const parsed = parseHexInput(hex.value, alphaOf(current()));
    if (parsed === null) hex.classList.add('invalid');
    else editor.setColor(editor.activeSlot, parsed);
  });
  hex.addEventListener('input', () => hex.classList.remove('invalid'));
  alpha.addEventListener('input', () => {
    editor.setColor(editor.activeSlot, ((current() & 0xffffff00) | Number(alpha.value)) >>> 0);
  });

  const palette = el('div', { class: 'palette', role: 'list', 'aria-label': 'Paleta rápida' });
  for (const color of QUICK_PALETTE) {
    const swatch = el('button', {
      type: 'button',
      class: 'swatch',
      role: 'listitem',
      title: `${color} (clic: primario, clic derecho: secundario)`,
      'aria-label': color,
    });
    swatch.style.background = swatchBackground(color);
    swatch.addEventListener('click', () => editor.setColor('primary', hexToPacked(color)));
    swatch.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      editor.setColor('secondary', hexToPacked(color));
    });
    palette.append(swatch);
  }

  container.append(
    el('h2', {}, 'Color'),
    el('div', { class: 'slots' }, secondary, primary, swap),
    el('div', { class: 'color-editor' }, picker, hex),
    el('label', { class: 'alpha-row' }, 'Alfa ', alpha, alphaValue),
    el('h2', {}, 'Paleta'),
    palette,
  );

  const update = (): void => {
    primary.style.background = swatchBackground(packedToHex(editor.primary));
    secondary.style.background = swatchBackground(packedToHex(editor.secondary));
    primary.classList.toggle('selected', editor.activeSlot === 'primary');
    secondary.classList.toggle('selected', editor.activeSlot === 'secondary');
    const color = packedToHex(current());
    picker.value = color.slice(0, 7).toLowerCase();
    if (document.activeElement !== hex) hex.value = color;
    alpha.value = String(alphaOf(current()));
    alphaValue.textContent = String(alphaOf(current()));
  };
  editor.subscribe((kind) => {
    if (kind === 'colors') update();
  });
  update();
}
