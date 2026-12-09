import type { Cel } from '@pixelforge/core';
import { CelSurface } from './renderer';

/**
 * Draws a cel scaled to fit a small canvas (integer scale when it fits, so
 * pixels stay square), over a checkerboard for transparency.
 */
export function drawThumbnail(target: HTMLCanvasElement, cel: Cel): void {
  const ctx = target.getContext('2d');
  if (!ctx) return;
  const { width, height } = target;
  const fit = Math.min(width / cel.width, height / cel.height);
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  const w = Math.max(1, Math.round(cel.width * scale));
  const h = Math.max(1, Math.round(cel.height * scale));
  const x = Math.floor((width - w) / 2);
  const y = Math.floor((height - h) / 2);

  ctx.clearRect(0, 0, width, height);
  const square = 4;
  for (let cy = 0; cy < h; cy += square) {
    for (let cx = 0; cx < w; cx += square) {
      ctx.fillStyle = (cx / square + cy / square) % 2 === 0 ? '#5a5d66' : '#44464e';
      ctx.fillRect(x + cx, y + cy, Math.min(square, w - cx), Math.min(square, h - cy));
    }
  }
  const surface = new CelSurface(cel.width, cel.height);
  surface.upload(cel);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(surface.canvas, x, y, w, h);
}
