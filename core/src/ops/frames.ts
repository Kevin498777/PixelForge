import type { Command } from '../history/history';
import type { Cel, Frame, Project, Tag } from '../model';
import { cloneCel } from '../pixels';
import { makeCommand } from './command';

/** Next frame id: one more than the largest in use, so PNG names of existing frames do not change. */
export function nextFrameId(project: Project): number {
  return project.frames.reduce((m, frame) => Math.max(m, frame.id), -1) + 1;
}

function checkIndex(project: Project, index: number): Frame {
  const frame = project.frames[index];
  if (!frame) throw new RangeError(`El frame ${index} no existe`);
  return frame;
}

function cloneTags(tags: Tag[]): Tag[] {
  return tags.map((tag) => ({ ...tag }));
}

/** Tags after inserting a frame at `index`: later tags shift, tags that contain the spot grow. */
export function tagsAfterInsert(tags: Tag[], index: number): Tag[] {
  return tags.map((tag) => ({
    ...tag,
    from: tag.from >= index ? tag.from + 1 : tag.from,
    to: tag.to >= index ? tag.to + 1 : tag.to,
  }));
}

/** Tags after removing the frame at `index`: later tags shift, tags left with no frames disappear. */
export function tagsAfterRemove(tags: Tag[], index: number): Tag[] {
  return tags
    .filter((tag) => !(tag.from === index && tag.to === index))
    .map((tag) => ({
      ...tag,
      from: tag.from > index ? tag.from - 1 : tag.from,
      to: tag.to >= index ? tag.to - 1 : tag.to,
    }));
}

/** Replaces frames list and tags together, so undo restores both exactly. */
function framesCommand(label: string, project: Project, frames: Frame[], tags: Tag[]): Command {
  const beforeFrames = [...project.frames];
  const beforeTags = cloneTags(project.tags);
  const afterTags = cloneTags(tags);
  return makeCommand(
    label,
    () => {
      project.frames.splice(0, project.frames.length, ...frames);
      project.tags = cloneTags(afterTags);
    },
    () => {
      project.frames.splice(0, project.frames.length, ...beforeFrames);
      project.tags = cloneTags(beforeTags);
    },
  );
}

function defaultDuration(project: Project): number {
  return Math.round(1000 / project.fps);
}

/** Inserts an empty frame at `index`. Duration: the project's fps. */
export function addFrame(project: Project, index: number): { command: Command; frame: Frame } {
  const at = Math.max(0, Math.min(index, project.frames.length));
  const frame: Frame = { id: nextFrameId(project), duration: defaultDuration(project), cels: {} };
  const frames = [...project.frames];
  frames.splice(at, 0, frame);
  return { command: framesCommand('Nuevo frame', project, frames, tagsAfterInsert(project.tags, at)), frame };
}

/** Copies the frame at `index` (pixels and duration) right after it. */
export function duplicateFrame(project: Project, index: number): { command: Command; frame: Frame } {
  const source = checkIndex(project, index);
  const cels: Record<string, Cel> = {};
  for (const [layerId, cel] of Object.entries(source.cels)) cels[layerId] = cloneCel(cel);
  const frame: Frame = { id: nextFrameId(project), duration: source.duration, cels };
  const frames = [...project.frames];
  frames.splice(index + 1, 0, frame);
  // A copy of a tag's last frame belongs to that tag too, as with any frame inside it.
  const tags = tagsAfterInsert(project.tags, index + 1).map((tag, i) =>
    project.tags[i]?.to === index ? { ...tag, to: tag.to + 1 } : tag,
  );
  return {
    command: framesCommand('Duplicar frame', project, frames, tags),
    frame,
  };
}

/** Removes the frame at `index`. The project must keep at least one frame. */
export function removeFrame(project: Project, index: number): Command {
  checkIndex(project, index);
  if (project.frames.length <= 1) throw new RangeError('El proyecto necesita al menos un frame');
  const frames = project.frames.filter((_, i) => i !== index);
  return framesCommand('Borrar frame', project, frames, tagsAfterRemove(project.tags, index));
}

/** Moves the frame at `from` to position `to`. Tags keep their positions. */
export function moveFrame(project: Project, from: number, to: number): Command {
  checkIndex(project, from);
  checkIndex(project, to);
  const frames = [...project.frames];
  const [frame] = frames.splice(from, 1);
  if (frame) frames.splice(to, 0, frame);
  return framesCommand('Mover frame', project, frames, project.tags);
}

/** Changes how long a frame is shown (ms). Returns null if it would not change. */
export function setFrameDuration(project: Project, index: number, duration: number): Command | null {
  const frame = checkIndex(project, index);
  if (!(duration > 0) || !Number.isFinite(duration)) throw new RangeError('La duración debe ser mayor que 0');
  const before = frame.duration;
  const after = Math.round(duration);
  if (before === after) return null;
  return makeCommand(
    'Duración del frame',
    () => (frame.duration = after),
    () => (frame.duration = before),
  );
}

/** Sets the project fps and gives every frame the matching duration. */
export function setProjectFps(project: Project, fps: number): Command | null {
  if (!(fps > 0) || !Number.isFinite(fps)) throw new RangeError('Los fps deben ser mayores que 0');
  const beforeFps = project.fps;
  const beforeDurations = project.frames.map((frame) => frame.duration);
  const duration = Math.round(1000 / fps);
  if (beforeFps === fps && beforeDurations.every((d) => d === duration)) return null;
  const frames = [...project.frames];
  return makeCommand(
    'Cambiar FPS',
    () => {
      project.fps = fps;
      for (const frame of frames) frame.duration = duration;
    },
    () => {
      project.fps = beforeFps;
      frames.forEach((frame, i) => (frame.duration = beforeDurations[i] ?? frame.duration));
    },
  );
}
