import type { Editor } from '../editor';
import { createSelectionMover, onSelection } from './selection';
import type { Tool, ToolPointer } from './tool';

/**
 * Text: click where the text should start and type it. It is placed as
 * floating pixels in the primary color, so it can still be dragged into
 * place; Esc or any other action drops it.
 */
export function createTextTool(): Tool {
  const mover = createSelectionMover('Mover texto');
  let moving = false;
  return {
    id: 'text',
    label: 'Texto',
    shortcut: 'T',
    begin(editor: Editor, pointer: ToolPointer) {
      moving = !!editor.floating && onSelection(editor, pointer);
      if (moving) mover.begin(editor, pointer);
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (moving) mover.move(editor, pointer);
    },
    end(editor: Editor, pointer: ToolPointer) {
      if (moving) {
        mover.end(editor, pointer);
        moving = false;
        return;
      }
      editor.dropFloating();
      if (!editor.editableCel()) return;
      editor.requestText?.(pointer.x, pointer.y);
    },
    cancel(editor: Editor) {
      if (moving) mover.cancel(editor);
      moving = false;
    },
  };
}
