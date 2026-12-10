/**
 * Final position of a dragged item: how many of the other items have their
 * center before the pointer. Matches "remove at `from`, insert at result".
 */
export function dropIndex(centers: number[], from: number, pointer: number): number {
  return centers.filter((center, i) => i !== from && center < pointer).length;
}

/** Grid version: the item whose center is closest to the pointer. */
export function nearestIndex(centers: [number, number][], x: number, y: number): number {
  let best = 0;
  let bestDistance = Infinity;
  centers.forEach(([cx, cy], i) => {
    const distance = (cx - x) ** 2 + (cy - y) ** 2;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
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
  /** 'grid': items wrap in rows (palette swatches); the drop goes to the nearest item. */
  axis: 'x' | 'y' | 'grid';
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
    const points = items.map((item): [number, number] => {
      const rect = item.getBoundingClientRect();
      return [rect.left + rect.width / 2, rect.top + rect.height / 2];
    });
    const centers = points.map(([x, y]) => (axis === 'x' ? x : y));
    items[index]?.classList.add('dragging');
    let target = index;

    const onMove = (e: PointerEvent): void => {
      target =
        axis === 'grid'
          ? nearestIndex(points, e.clientX, e.clientY)
          : dropIndex(centers, index, axis === 'x' ? e.clientX : e.clientY);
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
