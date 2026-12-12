import type { Editor } from '../../editor';
import { clampZoom, zoomAt } from '../../viewport';
import { iconButton } from '../dom';
import { ICONS } from '../icons';

/** Below this many pixels of movement a press on the zoom button counts as a tap. */
const TAP_SLOP = 8;
/** Pixels of vertical drag that double (up) or halve (down) the zoom. */
const DRAG_PER_DOUBLING = 120;

/**
 * Round buttons floating over the canvas on phones, for one thumb: drag the
 * left one to move the canvas, drag the right one up or down to zoom (a tap fits
 * the image to the screen).
 */
export function mountCanvasButtons(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  editor: Editor,
  fit: () => void,
): void {
  const pan = iconButton('Desplazar el lienzo: arrastra este botón', null, ICONS['move'] ?? '', () => undefined);
  const zoom = iconButton(
    'Lupa: arrastra arriba para acercar, abajo para alejar; toca para ajustar',
    null,
    ICONS['magnifier'] ?? '',
    () => undefined,
  );
  pan.classList.add('m-only', 'm-float', 'm-float-left');
  zoom.classList.add('m-only', 'm-float', 'm-float-right');

  drag(pan, (dx, dy) => {
    const view = editor.viewport;
    editor.setViewport({ ...view, x: view.x + dx, y: view.y + dy });
  });

  let startZoom = editor.viewport.zoom;
  let total = 0;
  drag(
    zoom,
    (_dx, _dy, fromStartY) => {
      total = Math.max(total, Math.abs(fromStartY));
      const next = clampZoom(startZoom * 2 ** (-fromStartY / DRAG_PER_DOUBLING));
      editor.setViewport(zoomAt(editor.viewport, next, canvas.clientWidth / 2, canvas.clientHeight / 2));
    },
    () => {
      startZoom = editor.viewport.zoom;
      total = 0;
    },
    () => {
      if (total < TAP_SLOP) fit();
    },
  );

  stage.append(pan, zoom);
}

/** Pointer drag on a button: reports the movement since the last event and the total vertical travel. */
function drag(
  button: HTMLElement,
  onMove: (dx: number, dy: number, fromStartY: number) => void,
  onStart: () => void = () => undefined,
  onEnd: () => void = () => undefined,
): void {
  let last: { id: number; x: number; y: number; startY: number } | null = null;
  button.addEventListener('pointerdown', (event) => {
    if (last) return;
    button.setPointerCapture(event.pointerId);
    last = { id: event.pointerId, x: event.clientX, y: event.clientY, startY: event.clientY };
    onStart();
  });
  button.addEventListener('pointermove', (event) => {
    if (!last || event.pointerId !== last.id) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    last.x = event.clientX;
    last.y = event.clientY;
    onMove(dx, dy, event.clientY - last.startY);
  });
  const finish = (event: PointerEvent): void => {
    if (!last || event.pointerId !== last.id) return;
    last = null;
    if (event.type === 'pointerup') onEnd();
  };
  button.addEventListener('pointerup', finish);
  button.addEventListener('pointercancel', finish);
}
