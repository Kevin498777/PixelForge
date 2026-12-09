import type { Editor } from '../editor';
import { TOOLS } from '../tools';
import { iconButton } from './dom';
import { ICONS } from './icons';

/** Left toolbar: one button per tool, with its shortcut in the tooltip. */
export function mountToolbar(container: HTMLElement, editor: Editor): void {
  const buttons = TOOLS.map((tool) => {
    const button = iconButton(tool.label, tool.shortcut, ICONS[tool.id] ?? tool.label, () => editor.setTool(tool.id));
    button.dataset['tool'] = tool.id;
    container.append(button);
    return button;
  });

  const update = (): void => {
    for (const button of buttons) {
      const active = button.dataset['tool'] === editor.tool;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  };
  editor.subscribe((kind) => {
    if (kind === 'tool') update();
  });
  update();
}
