import type { Command } from '../history/history';

/**
 * Builds a structural command from two functions. Unlike PixelCommand (recorded
 * while drawing, pushed already applied), structural commands are returned
 * unapplied: run them with `command.redo()` and then push them to the history.
 */
export function makeCommand(label: string, redo: () => void, undo: () => void): Command {
  return { label, redo, undo };
}
