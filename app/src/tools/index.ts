import type { ToolId } from '../editor';
import { createPencil } from './pencil';
import { createMagicWandTool, createRectSelectTool } from './selection';
import { createShapeTool } from './shapes';
import { createEyedropperTool, createFillTool, createMoveTool } from './simple';
import type { Tool } from './tool';

/** Tools in toolbar order. */
export const TOOLS: readonly Tool[] = [
  createPencil(false),
  createPencil(true),
  createFillTool(),
  createEyedropperTool(),
  createShapeTool('line'),
  createShapeTool('rect'),
  createShapeTool('ellipse'),
  createMoveTool(),
  createRectSelectTool(),
  createMagicWandTool(),
];

export function getTool(id: ToolId): Tool {
  const tool = TOOLS.find((t) => t.id === id);
  if (!tool) throw new Error(`Herramienta desconocida: ${id}`);
  return tool;
}
