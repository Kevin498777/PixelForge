import { describe, expect, it } from 'vitest';
import {
  compositeFrame,
  createCel,
  createProject,
  getPixel,
  isCelEmpty,
  nextPosition,
  playSequence,
  setPixel,
} from '../src';

describe('compositeFrame', () => {
  function twoLayers() {
    const project = createProject({ name: 'c', width: 2, height: 1 });
    project.layers.push({ id: 'l2', name: 'arriba', visible: true, opacity: 1, locked: false, blendMode: 'normal' });
    const bottom = project.frames[0]!.cels['l1']!;
    const top = createCel(2, 1);
    project.frames[0]!.cels['l2'] = top;
    setPixel(bottom, 0, 0, { r: 0, g: 0, b: 255, a: 255 });
    setPixel(bottom, 1, 0, { r: 0, g: 0, b: 255, a: 255 });
    setPixel(top, 0, 0, { r: 255, g: 0, b: 0, a: 255 });
    setPixel(top, 1, 0, { r: 255, g: 0, b: 0, a: 128 });
    return project;
  }

  it('la capa de arriba tapa a la de abajo y mezcla el alfa parcial', () => {
    const out = compositeFrame(twoLayers(), 0);
    expect(getPixel(out, 0, 0)).toEqual({ r: 255, g: 0, b: 0, a: 255 });
    expect(getPixel(out, 1, 0)).toEqual({ r: 128, g: 0, b: 127, a: 255 });
  });

  it('respeta la opacidad y la visibilidad de las capas', () => {
    const project = twoLayers();
    project.layers[1]!.opacity = 0.5;
    expect(getPixel(compositeFrame(project, 0), 0, 0)).toEqual({ r: 128, g: 0, b: 128, a: 255 });
    project.layers[1]!.visible = false;
    expect(getPixel(compositeFrame(project, 0), 0, 0)).toEqual({ r: 0, g: 0, b: 255, a: 255 });
  });

  it('sobre transparente conserva el color exacto', () => {
    const project = createProject({ name: 'c', width: 1, height: 1 });
    setPixel(project.frames[0]!.cels['l1']!, 0, 0, { r: 10, g: 20, b: 30, a: 77 });
    expect(getPixel(compositeFrame(project, 0), 0, 0)).toEqual({ r: 10, g: 20, b: 30, a: 77 });
  });

  it('isCelEmpty detecta celdas transparentes', () => {
    const cel = createCel(2, 2);
    expect(isCelEmpty(cel)).toBe(true);
    setPixel(cel, 1, 1, { r: 0, g: 0, b: 0, a: 1 });
    expect(isCelEmpty(cel)).toBe(false);
  });
});

describe('reproducción', () => {
  it('secuencias hacia adelante y ping-pong', () => {
    expect(playSequence({ from: 0, to: 3, direction: 'forward' })).toEqual([0, 1, 2, 3]);
    expect(playSequence({ from: 0, to: 3, direction: 'pingpong' })).toEqual([0, 1, 2, 3, 2, 1]);
    expect(playSequence({ from: 2, to: 4, direction: 'pingpong' })).toEqual([2, 3, 4, 3]);
    expect(playSequence({ from: 1, to: 2, direction: 'pingpong' })).toEqual([1, 2]);
    expect(playSequence({ from: 5, to: 5, direction: 'pingpong' })).toEqual([5]);
  });

  it('bucle o parada al final', () => {
    expect(nextPosition(0, 3, true)).toBe(1);
    expect(nextPosition(2, 3, true)).toBe(0);
    expect(nextPosition(2, 3, false)).toBeNull();
  });
});
