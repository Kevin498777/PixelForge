import { describe, expect, it } from 'vitest';
import { dropIndex } from '../src/ui/dragReorder';

describe('dropIndex', () => {
  const centers = [10, 30, 50, 70]; // four items

  it('sin moverse se queda en su sitio', () => {
    expect(dropIndex(centers, 1, 30)).toBe(1);
    expect(dropIndex(centers, 1, 35)).toBe(1);
  });

  it('arrastrar hacia adelante y hacia atrás', () => {
    expect(dropIndex(centers, 0, 55)).toBe(2);
    expect(dropIndex(centers, 0, 99)).toBe(3);
    expect(dropIndex(centers, 3, 5)).toBe(0);
    expect(dropIndex(centers, 3, 40)).toBe(2);
  });
});
