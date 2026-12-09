export const PROJECT_JSON = 'project.json';
export const FRAMES_DIR = 'frames';

/** Relative path of a cel PNG inside a pixproj folder, e.g. "frames/frame000_layerl1.png". */
export function celPath(frameId: number, layerId: string): string {
  return `${FRAMES_DIR}/frame${String(frameId).padStart(3, '0')}_layer${layerId}.png`;
}
