import type { ToolId } from '../editor';
import { createPencil } from './pencil';
import { createGradientTool } from './gradient';
import { createLassoTool, createMagicWandTool, createRectSelectTool } from './selection';
import { createShadeTool } from './shade';
import { createTextTool } from './text';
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
  createGradientTool(),
  createShadeTool(),
  createTextTool(),
  createMoveTool(),
  createRectSelectTool(),
  createLassoTool(),
  createMagicWandTool(),
];

export function getTool(id: ToolId): Tool {
  const tool = TOOLS.find((t) => t.id === id);
  if (!tool) throw new Error(`Herramienta desconocida: ${id}`);
  return tool;
}
