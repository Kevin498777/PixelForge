import type { Editor } from '../editor';
import { escapeSelection } from '../selectionActions';

export interface BackTargets {
  /** Stops playback; false if it was not playing. */
  stopPlaying: () => boolean;
}

/**
 * What the Back button closes, topmost first: an open dialog, the side panel
 * drawer, the preview window, floating pixels or the selection, and playback.
 * Returns false when nothing was open (the app may then go to the background).
 */
export function closeTopmost(editor: Editor, targets: BackTargets, doc: Document = document): boolean {
  const dialogs = [...doc.querySelectorAll('dialog')].filter((d) => d.open);
  const dialog = dialogs[dialogs.length - 1];
  if (dialog) {
    // Same as Esc: listeners of "cancel" may keep the dialog open.
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
    return true;
  }
  const panel = doc.querySelector<HTMLElement>('[aria-controls="side-panel"][aria-expanded="true"]');
  if (panel && doc.querySelector('.app.panel-open')) {
    panel.click();
    return true;
  }
  const preview = doc.querySelector<HTMLElement>('.preview-window:not([hidden])');
  if (preview) {
    preview.querySelector<HTMLElement>('.preview-header button:last-child')?.click();
    return true;
  }
  if (editor.floating || editor.selection) {
    escapeSelection(editor);
    return true;
  }
  return targets.stopPlaying();
}
