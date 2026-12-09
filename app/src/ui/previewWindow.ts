import { compositeFrame } from '@pixelforge/core';
import type { ChangeKind, Editor } from '../editor';
import { CelSurface } from '../render/renderer';
import { el, iconButton } from './dom';
import { ICONS } from './icons';

/**
 * Floating, movable preview: the current frame at real size (1x) and scaled.
 * Follows playback, so it shows the animation while you keep editing zoomed in.
 */
export function mountPreviewWindow(stage: HTMLElement, editor: Editor): { toggle: () => void } {
  const real = el('canvas', { class: 'preview-real', 'aria-label': 'Tamaño real' });
  const scaled = el('canvas', { class: 'preview-scaled', 'aria-label': 'Escalada' });
  const scale = el('select', { 'aria-label': 'Escala de la vista previa', title: 'Escala' });
  for (const s of [2, 3, 4, 6, 8]) scale.append(el('option', { value: String(s) }, `${s}x`));
  scale.value = '4';
  const close = iconButton('Cerrar vista previa', null, ICONS['close'] ?? '', () => toggle());
  const header = el('div', { class: 'preview-header' }, el('span', {}, 'Vista previa'), scale, close);
  const panel = el(
    'div',
    { class: 'preview-window', hidden: true, role: 'dialog', 'aria-label': 'Vista previa' },
    header,
    el('div', { class: 'preview-body' }, real, scaled),
  );
  stage.append(panel);

  let surface: CelSurface | null = null;
  let requested = false;
  const draw = (): void => {
    requested = false;
    if (panel.hidden) return;
    const { width, height } = editor.project;
    if (!surface || surface.canvas.width !== width || surface.canvas.height !== height)
      surface = new CelSurface(width, height);
    surface.upload(compositeFrame(editor.project, editor.frameIndex));
    const factor = Number(scale.value);
    // Real size uses CSS pixels; scaled uses the chosen integer factor.
    for (const [canvas, s] of [
      [real, 1],
      [scaled, factor],
    ] as const) {
      canvas.width = width * s;
      canvas.height = height * s;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(surface.canvas, 0, 0, width * s, height * s);
    }
  };
  const request = (): void => {
    if (requested) return;
    requested = true;
    requestAnimationFrame(draw);
  };
  scale.addEventListener('change', request);

  // Drag by the header, kept inside the stage.
  header.style.touchAction = 'none';
  header.addEventListener('pointerdown', (event) => {
    if (event.target !== header && !(event.target instanceof HTMLSpanElement)) return;
    header.setPointerCapture(event.pointerId);
    const startX = event.clientX - panel.offsetLeft;
    const startY = event.clientY - panel.offsetTop;
    const onMove = (e: PointerEvent): void => {
      const maxX = stage.clientWidth - panel.offsetWidth;
      const maxY = stage.clientHeight - panel.offsetHeight;
      panel.style.left = `${Math.max(0, Math.min(maxX, e.clientX - startX))}px`;
      panel.style.top = `${Math.max(0, Math.min(maxY, e.clientY - startY))}px`;
      panel.style.right = 'auto';
    };
    const onUp = (): void => {
      header.removeEventListener('pointermove', onMove);
      header.removeEventListener('pointerup', onUp);
    };
    header.addEventListener('pointermove', onMove);
    header.addEventListener('pointerup', onUp);
  });

  const redraws: ChangeKind[] = ['pixels', 'structure', 'selection', 'project', 'history'];
  editor.subscribe((kind) => {
    if (redraws.includes(kind)) request();
  });

  function toggle(): void {
    panel.hidden = !panel.hidden;
    request();
  }
  return { toggle };
}
