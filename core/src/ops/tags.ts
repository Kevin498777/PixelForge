import type { Command } from '../history/history';
import type { Project, Tag } from '../model';
import { makeCommand } from './command';

function checkTag(project: Project, tag: Tag): void {
  if (tag.name.trim() === '') throw new RangeError('El tag necesita un nombre');
  if (!Number.isInteger(tag.from) || !Number.isInteger(tag.to) || tag.from < 0 || tag.from > tag.to) {
    throw new RangeError('El rango del tag no es válido');
  }
  if (tag.to >= project.frames.length) throw new RangeError(`El frame ${tag.to} no existe`);
}

function replaceTags(label: string, project: Project, tags: Tag[]): Command {
  const before = project.tags.map((t) => ({ ...t }));
  const after = tags.map((t) => ({ ...t }));
  return makeCommand(
    label,
    () => (project.tags = after.map((t) => ({ ...t }))),
    () => (project.tags = before.map((t) => ({ ...t }))),
  );
}

export function addTag(project: Project, tag: Tag): Command {
  checkTag(project, tag);
  return replaceTags('Nuevo tag', project, [...project.tags, { ...tag }]);
}

export function updateTag(project: Project, index: number, changes: Partial<Tag>): Command {
  const current = project.tags[index];
  if (!current) throw new RangeError(`El tag ${index} no existe`);
  const updated = { ...current, ...changes };
  checkTag(project, updated);
  return replaceTags(
    'Editar tag',
    project,
    project.tags.map((tag, i) => (i === index ? updated : tag)),
  );
}

export function removeTag(project: Project, index: number): Command {
  if (!project.tags[index]) throw new RangeError(`El tag ${index} no existe`);
  return replaceTags(
    'Borrar tag',
    project,
    project.tags.filter((_, i) => i !== index),
  );
}
