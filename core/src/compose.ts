import type { Cel, Project } from './model';
import { createCel } from './pixels';

/** True if every pixel is fully transparent. Such cels are not saved. */
export function isCelEmpty(cel: Cel): boolean {
  const data = cel.data;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return false;
  return true;
}

/**
 * Paints `source` over `target` in place with an extra opacity (0-1).
 * Normal "source over" blending on straight (non-premultiplied) alpha, so the
 * result matches what the person sees and exports stay exact.
 */
export function blendOver(target: Cel, source: Cel, opacity = 1): void {
  const dst = target.data;
  const src = source.data;
  for (let i = 0; i < dst.length; i += 4) {
    const sa = ((src[i + 3] ?? 0) / 255) * opacity;
    if (sa <= 0) continue;
    const da = (dst[i + 3] ?? 0) / 255;
    const outA = sa + da * (1 - sa);
    const keep = da * (1 - sa);
    for (let c = 0; c < 3; c++) {
      dst[i + c] = Math.round(((src[i + c] ?? 0) * sa + (dst[i + c] ?? 0) * keep) / outA);
    }
    dst[i + 3] = Math.round(outA * 255);
  }
}

/** The frame as seen: visible layers from bottom to top, each with its opacity. */
export function compositeFrame(project: Project, frameIndex: number): Cel {
  const out = createCel(project.width, project.height);
  const frame = project.frames[frameIndex];
  if (!frame) return out;
  for (const layer of project.layers) {
    const cel = frame.cels[layer.id];
    if (cel && layer.visible && layer.opacity > 0) blendOver(out, cel, layer.opacity);
  }
  return out;
}
