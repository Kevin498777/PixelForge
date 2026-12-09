/**
 * Final position of a dragged item: how many of the other items have their
 * center before the pointer. Matches "remove at `from`, insert at result".
 */
export function dropIndex(centers: number[], from: number, pointer: number): number {
  return centers.filter((center, i) => i !== from && center < pointer).length;
}

/**
 * Reordering by dragging with mouse, pen or finger (HTML drag-and-drop does
 * not work with touch). The handle starts the drag.
 */
export function enableDragReorder(options: {
  handle: HTMLElement;
  /** Items in visual order, including the dragged one. */
  items: () => HTMLElement[];
  /** Visual position of the dragged item. */
  index: number;
  axis: 'x' | 'y';
  onDrop: (from: number, to: number) => void;
}): void {
  const { handle, axis, index } = options;
  handle.style.touchAction = 'none';
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    handle.setPointerCapture(event.pointerId);
    const items = options.items();
    const centers = items.map((item) => {
      const rect = item.getBoundingClientRect();
      return axis === 'x' ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
    });
    items[index]?.classList.add('dragging');
    let target = index;

    const onMove = (e: PointerEvent): void => {
      target = dropIndex(centers, index, axis === 'x' ? e.clientX : e.clientY);
      // Highlight the item the dragged one will land next to.
      items.forEach((item, i) => item.classList.toggle('drop-target', i === target && i !== index));
    };
    const onUp = (): void => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      items.forEach((item) => item.classList.remove('drop-target', 'dragging'));
      if (target !== index) options.onDrop(index, target);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  });
}
