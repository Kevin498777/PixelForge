import { describe, expect, it } from 'vitest';
import { createCel, hexToPacked, History, PixelRecorder, readPacked } from '../src';

const RED = hexToPacked('#FF0000FF');
const BLUE = hexToPacked('#0000FFFF');

function stroke(history: History, recorder: PixelRecorder, points: [number, number][], color: number): void {
  for (const [x, y] of points) recorder.set(x, y, color);
  const command = recorder.commit('Lápiz');
  if (command) history.push(command);
}

describe('PixelRecorder', () => {
  it('guarda solo los píxeles que cambiaron', () => {
    const cel = createCel(4, 4);
    const recorder = new PixelRecorder(cel);
    recorder.set(0, 0, RED);
    recorder.set(0, 0, BLUE); // mismo píxel dos veces: un solo cambio
    recorder.set(1, 0, 0); // ya era transparente: no cuenta
    recorder.set(9, 9, RED); // fuera del lienzo: se ignora
    const command = recorder.commit('Lápiz');
    expect(command?.pixelCount).toBe(1);
    expect(readPacked(cel, 0)).toBe(BLUE);
  });

  it('commit devuelve null si nada cambió', () => {
    const recorder = new PixelRecorder(createCel(2, 2));
    recorder.set(0, 0, 0);
    expect(recorder.commit('Lápiz')).toBeNull();
  });

  it('cancel restaura los píxeles tocados', () => {
    const cel = createCel(2, 2);
    const recorder = new PixelRecorder(cel);
    recorder.set(0, 0, RED);
    recorder.set(1, 1, RED);
    recorder.cancel();
    expect(cel.data.every((v) => v === 0)).toBe(true);
    expect(recorder.commit('Lápiz')).toBeNull();
  });
});

describe('History', () => {
  it('deshace y rehace varios trazos en orden', () => {
    const cel = createCel(3, 1);
    const history = new History();
    const recorder = new PixelRecorder(cel);
    stroke(history, recorder, [[0, 0]], RED);
    stroke(
      history,
      recorder,
      [
        [1, 0],
        [0, 0],
      ],
      BLUE,
    );

    history.undo();
    expect([readPacked(cel, 0), readPacked(cel, 1)]).toEqual([RED, 0]);
    history.undo();
    expect([readPacked(cel, 0), readPacked(cel, 1)]).toEqual([0, 0]);
    expect(history.canUndo).toBe(false);
    expect(history.undo()).toBeNull();

    history.redo();
    history.redo();
    expect([readPacked(cel, 0), readPacked(cel, 1)]).toEqual([BLUE, BLUE]);
    expect(history.canRedo).toBe(false);
    expect(history.redo()).toBeNull();
  });

  it('un trazo nuevo después de deshacer borra lo que se podía rehacer', () => {
    const cel = createCel(2, 1);
    const history = new History();
    const recorder = new PixelRecorder(cel);
    stroke(history, recorder, [[0, 0]], RED);
    history.undo();
    expect(history.canRedo).toBe(true);
    stroke(history, recorder, [[1, 0]], BLUE);
    expect(history.canRedo).toBe(false);
    expect([readPacked(cel, 0), readPacked(cel, 1)]).toEqual([0, BLUE]);
  });

  it('current permite saber si hay cambios sin guardar', () => {
    const history = new History();
    const recorder = new PixelRecorder(createCel(1, 1));
    const saved = history.current;
    stroke(history, recorder, [[0, 0]], RED);
    expect(history.current).not.toBe(saved);
    history.undo();
    expect(history.current).toBe(saved);
  });

  it('no tiene límite de pasos', () => {
    const cel = createCel(1, 1);
    const history = new History();
    const recorder = new PixelRecorder(cel);
    for (let i = 1; i <= 500; i++) stroke(history, recorder, [[0, 0]], i);
    for (let i = 0; i < 500; i++) history.undo();
    expect(readPacked(cel, 0)).toBe(0);
  });
});
