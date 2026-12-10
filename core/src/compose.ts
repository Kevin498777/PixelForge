import type { BlendMode, Cel, Project } from './model';
import { createCel } from './pixels';

/** True if every pixel is fully transparent. Such cels are not saved. */
export function isCelEmpty(cel: Cel): boolean {
  const data = cel.data;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return false;
  return true;
}

/** Separable blend functions on channels in 0-1 (W3C Compositing and Blending). */
const BLEND: Record<BlendMode, (backdrop: number, source: number) => number> = {
  normal: (_b, s) => s,
  multiply: (b, s) => b * s,
  screen: (b, s) => b + s - b * s,
  overlay: (b, s) => (b <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)),
  lighten: (b, s) => Math.max(b, s),
  darken: (b, s) => Math.min(b, s),
  add: (b, s) => Math.min(1, b + s),
  difference: (b, s) => Math.abs(b - s),
};

/**
 * Paints `source` over `target` in place with an extra opacity (0-1) and a
 * blend mode, on straight (non-premultiplied) alpha, so the result matches
 * what the person sees and exports stay exact. Where the backdrop is
 * transparent the source shows as is, whatever the mode.
 */
export function blendOver(target: Cel, source: Cel, opacity = 1, mode: BlendMode = 'normal'): void {
  const dst = target.data;
  const src = source.data;
  const blend = BLEND[mode];
  for (let i = 0; i < dst.length; i += 4) {
    const sa = ((src[i + 3] ?? 0) / 255) * opacity;
    if (sa <= 0) continue;
    const da = (dst[i + 3] ?? 0) / 255;
    const outA = sa + da * (1 - sa);
    const keep = da * (1 - sa);
    for (let c = 0; c < 3; c++) {
      const s = (src[i + c] ?? 0) / 255;
      const b = (dst[i + c] ?? 0) / 255;
      // Mixed source: the blend result where there is backdrop, the plain source where there is not.
      const mixed = mode === 'normal' ? s : (1 - da) * s + da * blend(b, s);
      dst[i + c] = Math.round(((mixed * sa + b * keep) / outA) * 255);
    }
    dst[i + 3] = Math.round(outA * 255);
  }
}

/** The frame as seen: visible layers from bottom to top, each with its opacity and blend mode. */
export function compositeFrame(project: Project, frameIndex: number): Cel {
  const out = createCel(project.width, project.height);
  const frame = project.frames[frameIndex];
  if (!frame) return out;
  for (const layer of project.layers) {
    const cel = frame.cels[layer.id];
    if (cel && layer.visible && layer.opacity > 0) blendOver(out, cel, layer.opacity, layer.blendMode);
  }
  return out;
}
