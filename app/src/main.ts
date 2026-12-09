// Phase 0 placeholder: proves the app builds against /core. The editor UI arrives in Phase 1.
import { createProject, FORMAT_VERSION } from '@pixelforge/core';

const project = createProject({ name: 'Nuevo', width: 32, height: 32 });
const root = document.querySelector<HTMLElement>('#app');
if (root) {
  root.textContent = `PixelForge (formato pixproj v${FORMAT_VERSION}): proyecto "${project.name}" de ${project.width}x${project.height}.`;
}
