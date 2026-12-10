import { z } from 'zod';
import { BLEND_MODES, FORMAT_VERSION, MAX_CANVAS_SIZE, MIN_CANVAS_SIZE, type BlendMode } from './model';
import { celPath } from './paths';

/** Largest project.json accepted, to avoid freezing on huge or hostile files. */
export const MAX_PROJECT_JSON_BYTES = 5 * 1024 * 1024;

const layerIdSchema = z.string().regex(/^l[0-9]+$/, 'el id de capa debe tener la forma l1, l2, l3…');
const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{8}$/, 'el color debe tener la forma #RRGGBBAA');
const canvasSizeSchema = z
  .number()
  .int('debe ser un número entero')
  .min(MIN_CANVAS_SIZE, `debe ser al menos ${MIN_CANVAS_SIZE}`)
  .max(MAX_CANVAS_SIZE, `debe ser como máximo ${MAX_CANVAS_SIZE}`);

const layerSchema = z.object({
  id: layerIdSchema,
  name: z.string(),
  visible: z.boolean(),
  opacity: z.number().min(0, 'la opacidad va de 0 a 1').max(1, 'la opacidad va de 0 a 1'),
  locked: z.boolean(),
  // Added in version 2. Version 1 files have none and open as "normal".
  blendMode: z
    .enum(BLEND_MODES, { message: `el modo de fusión debe ser uno de: ${BLEND_MODES.join(', ')}` })
    .optional(),
});

const frameSchema = z.object({
  id: z.number().int('debe ser un número entero').min(0, 'no puede ser negativo'),
  duration: z.number().positive('la duración debe ser mayor que 0'),
  cels: z.record(layerIdSchema, z.string()),
});

const tagSchema = z.object({
  name: z.string().min(1, 'el nombre del tag no puede estar vacío'),
  from: z.number().int().min(0),
  to: z.number().int().min(0),
  direction: z.enum(['forward', 'pingpong']),
});

export const projectFileSchema = z
  .object({
    version: z.union([z.literal(1), z.literal(FORMAT_VERSION)], { message: 'versión del formato no reconocida' }),
    name: z.string().min(1, 'el nombre no puede estar vacío'),
    width: canvasSizeSchema,
    height: canvasSizeSchema,
    fps: z.number().positive('los fps deben ser mayores que 0'),
    palette: z.array(hexColorSchema),
    layers: z.array(layerSchema).min(1, 'el proyecto necesita al menos una capa'),
    frames: z.array(frameSchema).min(1, 'el proyecto necesita al menos un frame'),
    tags: z.array(tagSchema),
    metadata: z.record(z.string(), z.unknown()),
  })
  .superRefine((project, ctx) => {
    // Cross-field rules that a per-field schema cannot express.
    const layerIds = new Set<string>();
    project.layers.forEach((layer, i) => {
      if (layerIds.has(layer.id)) {
        ctx.addIssue({ code: 'custom', path: ['layers', i, 'id'], message: `id de capa repetido "${layer.id}"` });
      }
      layerIds.add(layer.id);
    });

    const frameIds = new Set<number>();
    project.frames.forEach((frame, i) => {
      if (frameIds.has(frame.id)) {
        ctx.addIssue({ code: 'custom', path: ['frames', i, 'id'], message: `id de frame repetido ${frame.id}` });
      }
      frameIds.add(frame.id);
      for (const [layerId, path] of Object.entries(frame.cels)) {
        if (!layerIds.has(layerId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['frames', i, 'cels', layerId],
            message: `la capa "${layerId}" no existe en layers`,
          });
        }
        const expected = celPath(frame.id, layerId);
        if (path !== expected) {
          ctx.addIssue({
            code: 'custom',
            path: ['frames', i, 'cels', layerId],
            message: `la ruta debe ser "${expected}" y es "${path}"`,
          });
        }
      }
    });

    project.tags.forEach((tag, i) => {
      if (tag.from > tag.to) {
        ctx.addIssue({
          code: 'custom',
          path: ['tags', i],
          message: `"from" (${tag.from}) es mayor que "to" (${tag.to})`,
        });
      }
      if (tag.to >= project.frames.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['tags', i, 'to'],
          message: `el frame ${tag.to} no existe (hay ${project.frames.length} frames)`,
        });
      }
    });
  });

type ParsedProjectFile = z.infer<typeof projectFileSchema>;

/**
 * project.json in the current version (older files are migrated on read):
 * cels point to PNG paths.
 */
export type ProjectFile = Omit<ParsedProjectFile, 'version' | 'layers'> & {
  version: typeof FORMAT_VERSION;
  layers: (ParsedProjectFile['layers'][number] & { blendMode: BlendMode })[];
};

/** Brings a validated file of any supported version to the current one, without losing data. */
function migrate(file: ParsedProjectFile): ProjectFile {
  // 1 -> 2: layers gain a blend mode; "normal" is how version 1 drew them.
  return {
    ...file,
    version: FORMAT_VERSION,
    layers: file.layers.map((layer) => ({ ...layer, blendMode: layer.blendMode ?? 'normal' })),
  };
}

/** Thrown when a project or its files do not follow the pixproj format. */
export class ProjectValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: string[]) {
    super(`Proyecto inválido:\n- ${issues.join('\n- ')}`);
    this.name = 'ProjectValidationError';
    this.issues = issues;
  }
}

function formatPath(path: readonly PropertyKey[]): string {
  return path.length === 0 ? '(raíz)' : path.map(String).join('.');
}

/** Validates already-parsed JSON. Returns it typed or throws ProjectValidationError. */
export function validateProjectJson(value: unknown): ProjectFile {
  // A clear message for future versions, instead of a generic "invalid literal".
  if (typeof value === 'object' && value !== null && 'version' in value) {
    const version = (value as { version: unknown }).version;
    if (typeof version === 'number' && version > FORMAT_VERSION) {
      throw new ProjectValidationError([
        `version: el proyecto usa la versión ${version} del formato y esta app solo entiende hasta la ${FORMAT_VERSION}`,
      ]);
    }
  }
  const result = projectFileSchema.safeParse(value);
  if (!result.success) {
    throw new ProjectValidationError(result.error.issues.map((i) => `${formatPath(i.path)}: ${i.message}`));
  }
  return migrate(result.data);
}

/** Parses the text of project.json and validates it. */
export function parseProjectJson(text: string): ProjectFile {
  if (text.length > MAX_PROJECT_JSON_BYTES) {
    throw new ProjectValidationError([`project.json es demasiado grande (máximo ${MAX_PROJECT_JSON_BYTES} bytes)`]);
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ProjectValidationError([`project.json no es JSON válido: ${reason}`]);
  }
  return validateProjectJson(value);
}
