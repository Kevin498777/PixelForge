/** A reversible change. `redo` is also how it is applied again after an undo. */
export interface Command {
  readonly label: string;
  undo(): void;
  redo(): void;
}

/**
 * Unlimited undo/redo. Commands are pushed already applied (a stroke is drawn
 * live and recorded while it happens), so `push` does not call `redo`.
 */
export class History {
  private readonly done: Command[] = [];
  private readonly undone: Command[] = [];

  push(command: Command): void {
    this.done.push(command);
    this.undone.length = 0;
  }

  undo(): Command | null {
    const command = this.done.pop();
    if (!command) return null;
    command.undo();
    this.undone.push(command);
    return command;
  }

  redo(): Command | null {
    const command = this.undone.pop();
    if (!command) return null;
    command.redo();
    this.done.push(command);
    return command;
  }

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  /** Last applied command, or null. Compare it with a saved value to know if there are unsaved changes. */
  get current(): Command | null {
    return this.done[this.done.length - 1] ?? null;
  }

  clear(): void {
    this.done.length = 0;
    this.undone.length = 0;
  }
}
