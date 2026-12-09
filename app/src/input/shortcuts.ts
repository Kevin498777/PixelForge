import { MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from '@pixelforge/core';
import type { Editor } from '../editor';
import { TOOLS } from '../tools';

export interface ShortcutActions {
  newProject: () => void;
  open: () => void;
  save: () => void;
  zoom: (direction: 1 | -1) => void;
  fit: () => void;
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/** Global keyboard shortcuts. Returns a function that reports whether space is held (for panning). */
export function attachShortcuts(editor: Editor, actions: ShortcutActions): () => boolean {
  let spaceHeld = false;

  window.addEventListener('keydown', (event) => {
    if (isTyping(event.target) || document.querySelector('dialog[open]')) return;
    const key = event.key.toLowerCase();
    const mod = event.ctrlKey || event.metaKey;

    if (mod) {
      const handlers: Record<string, () => void> = {
        z: () => (event.shiftKey ? editor.redo() : editor.undo()),
        y: () => editor.redo(),
        s: actions.save,
        o: actions.open,
        n: actions.newProject,
      };
      const handler = handlers[key];
      if (handler) {
        event.preventDefault();
        handler();
      }
      return;
    }
    if (event.altKey) return;

    if (key === ' ') {
      spaceHeld = true;
      event.preventDefault();
      return;
    }
    const tool = TOOLS.find((t) => t.shortcut.toLowerCase() === key);
    if (tool) {
      editor.setTool(tool.id);
      return;
    }
    const size = editor.options.size;
    const simple: Record<string, () => void> = {
      x: () => editor.swapColors(),
      '+': () => actions.zoom(1),
      '=': () => actions.zoom(1),
      '-': () => actions.zoom(-1),
      '0': actions.fit,
      '[': () => editor.setOptions({ size: Math.max(MIN_BRUSH_SIZE, size - 1) }),
      ']': () => editor.setOptions({ size: Math.min(MAX_BRUSH_SIZE, size + 1) }),
    };
    const handler = simple[key];
    if (handler) {
      event.preventDefault();
      handler();
    }
  });

  window.addEventListener('keyup', (event) => {
    if (event.key === ' ') spaceHeld = false;
  });
  window.addEventListener('blur', () => {
    spaceHeld = false;
  });

  return () => spaceHeld;
}
