import { fullRange, nextPosition, playSequence, type PlayRange, type TagDirection } from '@pixelforge/core';
import type { Editor } from '../editor';

/**
 * Plays the animation by moving the editor's active frame, waiting each
 * frame's own duration. The timing rules (sequence, loop) live in /core.
 */
export class Player {
  loop = true;
  /** Direction when playing the whole animation (tags carry their own). */
  direction: TagDirection = 'forward';
  /** Index of the tag to play, or null for the whole animation. */
  tagIndex: number | null = null;

  private timer: ReturnType<typeof setTimeout> | null = null;
  private sequence: number[] = [];
  private position = 0;

  constructor(private readonly editor: Editor) {
    // Structural edits can change the frames being played: stop instead of guessing.
    editor.subscribe((kind) => {
      if ((kind === 'structure' || kind === 'project') && this.playing) this.stop();
    });
  }

  get playing(): boolean {
    return this.timer !== null;
  }

  private range(): PlayRange {
    const tag = this.tagIndex === null ? undefined : this.editor.project.tags[this.tagIndex];
    if (tag) return { from: tag.from, to: tag.to, direction: tag.direction };
    return fullRange(this.editor.project, this.direction);
  }

  play(): void {
    if (this.playing) return;
    this.sequence = playSequence(this.range());
    // Start from the current frame if it belongs to the range.
    const start = this.sequence.indexOf(this.editor.frameIndex);
    this.position = Math.max(0, start);
    this.editor.playing = true;
    this.show();
    this.schedule();
    this.editor.emit('playback');
  }

  stop(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.editor.playing = false;
    this.editor.emit('playback');
  }

  toggle(): void {
    if (this.playing) this.stop();
    else this.play();
  }

  private show(): void {
    const index = this.sequence[this.position];
    if (index !== undefined) this.editor.selectFrame(index);
  }

  private schedule(): void {
    const duration = this.editor.project.frames[this.editor.frameIndex]?.duration ?? 100;
    this.timer = setTimeout(() => {
      const next = nextPosition(this.position, this.sequence.length, this.loop);
      if (next === null) {
        this.stop();
        return;
      }
      this.position = next;
      this.show();
      this.schedule();
    }, duration);
  }
}
