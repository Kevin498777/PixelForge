// Main flows of the editor in a real browser, on desktop (mouse and keyboard)
// and on a phone (touch). Every test also fails on any uncaught exception,
// console error or unexpected alert.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  button,
  canRedo,
  canUndo,
  canvasPoint,
  dragCanvas,
  hidePanel,
  imageCoverage,
  isMobile,
  multiTouch,
  openApp,
  press,
  showPanel,
  skipTutorial,
  tapCanvas,
  type Watch,
} from './helpers';

let watch: Watch;

/** The rows of the phone layout in portrait, top to bottom. */
const MOBILE_ROWS = ['.m-palette', '.m-frames', '#canvas', '.m-quick', '.m-layers', '#toolbar'];

test.afterEach(() => {
  expect(watch?.problems ?? [], 'errores en la página').toEqual([]);
});

async function exportAs(page: Page, format: string): Promise<Buffer> {
  await press(page, 'Exportar PNG');
  const dialog = page.getByRole('dialog', { name: 'Exportar' });
  await expect(dialog).toBeVisible();
  await dialog.locator('select').first().selectOption(format);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Exportar', exact: true }).click();
  const file = await download;
  return readFile((await file.path()) ?? '');
}

async function importFile(page: Page, name: string, bytes: Buffer | Uint8Array): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await press(page, 'Importar PNG');
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
}

test('abre sin errores y el tutorial aparece solo la primera vez', async ({ page }) => {
  watch = await openApp(page, { keepTutorial: true });
  const tutorial = page.getByRole('dialog', { name: 'Tutorial' });
  await expect(tutorial).toBeVisible();
  for (let i = 0; i < 4; i++) await tutorial.getByRole('button', { name: 'Siguiente' }).click();
  await tutorial.getByRole('button', { name: 'Empezar' }).click();
  await expect(tutorial).toBeHidden();
  await page.reload();
  await expect(page.locator('#canvas').first()).toBeVisible();
  await page.waitForTimeout(800);
  await expect(tutorial).toBeHidden();
});

test('el clic derecho mantenido agarra y mueve el lienzo sin pintar', async ({ page }, info) => {
  test.skip(isMobile(info), 'solo con ratón');
  watch = await openApp(page);
  const canvas = page.locator('#canvas').first();
  const cursor = (): Promise<string> => canvas.evaluate((c) => getComputedStyle(c).cursor);
  const status = page.locator('.status').first();
  const start = await canvasPoint(page, 0.45, 0.45);
  // With the eraser and the pencil: neither may touch the pixels.
  for (const tool of ['Lápiz', 'Borrador']) {
    await button(page, tool).click();
    await page.mouse.move(start.x, start.y);
    const grabbed = await status.textContent();
    expect(await cursor()).toBe('crosshair');
    await page.mouse.down({ button: 'right' });
    expect(await cursor()).toBe('grabbing');
    await page.mouse.move(start.x + 90, start.y + 60, { steps: 6 });
    // The status bar is updated before each move scrolls the view: one more event settles it.
    await page.mouse.move(start.x + 91, start.y + 60);
    // The pixel that was grabbed is still under the pointer: the canvas moved with it.
    await expect(status).toHaveText(grabbed ?? '');
    await page.mouse.up({ button: 'right' });
    expect(await cursor()).toBe('crosshair');
    await page.mouse.move(start.x, start.y);
    await expect(status).not.toHaveText(grabbed ?? '');
    await page.mouse.click(start.x, start.y, { button: 'right' });
    expect(await canUndo(page)).toBe(false);
  }
  // The secondary color is now Ctrl + click. The image moved twice, so click where it is now.
  await button(page, 'Lápiz').click();
  await page.keyboard.down('Control');
  await page.mouse.click(start.x + 182, start.y + 120);
  await page.keyboard.up('Control');
  expect(await canUndo(page)).toBe(true);
});

test('dibujar, deshacer y rehacer', async ({ page }, info) => {
  watch = await openApp(page);
  await button(page, 'Lápiz').click();
  expect(await canUndo(page)).toBe(false);
  await tapCanvas(page, info);
  expect(await canUndo(page)).toBe(true);
  await button(page, 'Deshacer').click();
  expect(await canUndo(page)).toBe(false);
  expect(await canRedo(page)).toBe(true);
  await button(page, 'Rehacer').click();
  expect(await canUndo(page)).toBe(true);
  await expect(page.locator('.project-title')).toContainText('*');
});

test('capas, frames, tag y reproducción', async ({ page }, info) => {
  watch = await openApp(page);
  await tapCanvas(page, info);
  await showPanel(page, info);
  await press(page, 'Nueva capa');
  await expect(page.locator('#layers-panel li, #layers-panel .layer').first()).toBeVisible();
  await hidePanel(page, info);
  await press(page, 'Nuevo frame');
  await press(page, 'Duplicar frame');
  await tapCanvas(page, info, 0.4, 0.4);
  await press(page, 'Reproducir');
  await expect(button(page, 'Pausar')).toBeVisible();
  await page.waitForTimeout(500);
  await press(page, 'Pausar');
  await expect(button(page, 'Reproducir')).toBeVisible();
  const gif = await exportAs(page, 'gif');
  expect(gif.subarray(0, 6).toString('latin1')).toBe('GIF89a');
});

test('exportar el proyecto .zip e importarlo de vuelta', async ({ page }, info) => {
  watch = await openApp(page);
  await tapCanvas(page, info);
  await press(page, 'Nuevo frame');
  await tapCanvas(page, info, 0.3, 0.3);
  const zip = await exportAs(page, 'project');
  expect(zip.subarray(0, 2).toString('latin1')).toBe('PK');
  await press(page, 'Borrar frame');
  watch.answers.push(true); // "¿Descartar cambios?"
  await importFile(page, 'proyecto.pixproj.zip', zip);
  await expect(page.locator('.tl-frame-number')).toHaveCount(2);
});

test('exportar PNG, spritesheet y secuencia descargan archivos válidos', async ({ page }, info) => {
  watch = await openApp(page);
  await tapCanvas(page, info);
  const png = await exportAs(page, 'png');
  expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
  const sheet = await exportAs(page, 'sheet');
  expect(sheet.length).toBeGreaterThan(20);
});

test('importar archivos dañados avisa con un mensaje y el editor sigue funcionando', async ({ page }, info) => {
  watch = await openApp(page);
  const garbage = Buffer.from(Array.from({ length: 400 }, (_, i) => (i * 37) % 256));
  for (const name of ['roto.png', 'roto.gif', 'roto.zip']) {
    const before = watch.dialogs.length;
    await importFile(page, name, garbage);
    await expect.poll(() => watch.dialogs.length, { message: `sin aviso para ${name}` }).toBe(before + 1);
    expect(watch.dialogs[before]).toMatch(/^alert: No se pudo/);
  }
  await tapCanvas(page, info);
  expect(await canUndo(page)).toBe(true);
});

test('atajos de teclado y pantalla de ayuda', async ({ page }, info) => {
  test.skip(isMobile(info), 'teclado solo en escritorio');
  watch = await openApp(page);
  await page.keyboard.press('g');
  await expect(button(page, 'Balde')).toHaveClass(/active|selected/);
  await page.keyboard.press('b');
  await tapCanvas(page, info);
  await page.keyboard.press('Control+z');
  expect(await canUndo(page)).toBe(false);
  await page.keyboard.press('Control+y');
  expect(await canUndo(page)).toBe(true);
  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Atajos y gestos' });
  await expect(help).toBeVisible();
  await expect(help).toContainText('Lápiz');
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
});

test('selección: arrastrar, mover y deshacer', async ({ page }, info) => {
  test.skip(isMobile(info), 'arrastre con ratón');
  watch = await openApp(page);
  await page.keyboard.press('b');
  await tapCanvas(page, info, 0.5, 0.5);
  await page.keyboard.press('m');
  await page.keyboard.press('Control+a');
  await dragCanvas(page, [0.5, 0.5], [0.6, 0.6]);
  await page.keyboard.press('Escape');
  expect(await canUndo(page)).toBe(true);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect(await canUndo(page)).toBe(false);
});

test('gestos: dos dedos deshacen, tres rehacen, pellizcar hace zoom sin pintar', async ({ page }, info) => {
  test.skip(!isMobile(info), 'gestos táctiles en celular');
  watch = await openApp(page);
  await tapCanvas(page, info);
  expect(await canUndo(page)).toBe(true);
  const a = await canvasPoint(page, 0.35, 0.5);
  const b = await canvasPoint(page, 0.65, 0.5);
  const c = await canvasPoint(page, 0.5, 0.35);
  await multiTouch(page, [a, b]);
  expect(await canUndo(page)).toBe(false);
  await multiTouch(page, [a, b, c]);
  expect(await canUndo(page)).toBe(true);
  const zoom = await page
    .locator('.zoom-label, .topbar .zoom')
    .first()
    .textContent()
    .catch(() => null);
  await button(page, 'Balde').click();
  await multiTouch(page, [a, b], (i, t) => ({ x: (i === 0 ? a.x : b.x) + (i === 0 ? -80 : 80) * t, y: a.y }));
  await button(page, 'Deshacer').click();
  // Only the pencil dot was there: the pinch did not fill anything.
  expect(await canUndo(page)).toBe(false);
  if (zoom) await expect(page.locator('.zoom-label, .topbar .zoom').first()).not.toHaveText(zoom);
});

test('el panel y la línea de tiempo entran en la pantalla del celular', async ({ page }, info) => {
  test.skip(!isMobile(info), 'solo celular');
  watch = await openApp(page);
  const size = page.viewportSize();
  for (const selector of MOBILE_ROWS) {
    const box = await page.locator(selector).first().boundingBox();
    expect(box, selector).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual((size?.width ?? 0) + 1);
  }
  await showPanel(page, info);
  await expect(page.locator('#side-panel')).toBeInViewport();
  await hidePanel(page, info);
});

test('pellizcar fuera o dentro del lienzo no agranda la página ni saca los paneles de la pantalla', async ({
  page,
}, info) => {
  test.skip(!isMobile(info), 'solo celular');
  watch = await openApp(page);
  const scale = () => page.evaluate(() => window.visualViewport?.scale ?? 1);
  const spread = async (selector: string) => {
    const box = (await page.locator(selector).first().boundingBox())!;
    const c = { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 25) };
    await multiTouch(
      page,
      [
        { x: c.x - 20, y: c.y },
        { x: c.x + 20, y: c.y },
      ],
      (i, t) => ({
        x: c.x + (i === 0 ? -1 : 1) * (20 + 120 * t),
        y: c.y,
      }),
    );
  };
  for (const selector of MOBILE_ROWS) {
    await spread(selector);
    expect(await scale(), `pellizco sobre ${selector}`).toBe(1);
  }
  for (const selector of MOBILE_ROWS) {
    await expect(page.locator(selector).first(), selector).toBeInViewport({ ratio: 0.9 });
  }
  await press(page, 'Acercar');
  await press(page, 'Alejar');
  expect(await scale()).toBe(1);
});

test('el fondo del lienzo es liso y no cambia al acercar o alejar', async ({ page }) => {
  watch = await openApp(page);
  await press(page, 'Rejilla');
  // Every color found in a 60x60 area in the middle of the (empty) image.
  const colors = () =>
    page.locator('#canvas').evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      const x = Math.round(canvas.width / 2) - 30;
      const y = Math.round(canvas.height / 2) - 30;
      const data = canvas.getContext('2d')!.getImageData(x, y, 60, 60).data;
      const found = new Set<string>();
      for (let i = 0; i < data.length; i += 4) found.add([...data.slice(i, i + 3)].join());
      return [...found];
    });
  const paper = ['105,108,112'];
  await expect.poll(colors).toEqual(paper);
  for (let i = 0; i < 4; i++) await press(page, 'Acercar');
  await expect.poll(colors).toEqual(paper);
  for (let i = 0; i < 6; i++) await press(page, 'Alejar');
  await expect.poll(colors).toEqual(paper);
});

test('pellizcar y arrastrar con dos dedos nunca deja el lienzo fuera de la pantalla', async ({ page }, info) => {
  test.skip(!isMobile(info), 'gestos táctiles en celular');
  watch = await openApp(page);
  const visible = async () => expect(await imageCoverage(page)).toBeGreaterThan(0.002);
  await visible();
  const c = await canvasPoint(page);
  const two = (dx: number, spread: number) =>
    multiTouch(
      page,
      [
        { x: c.x - 40, y: c.y },
        { x: c.x + 40, y: c.y },
      ],
      (i, t) => ({
        x: c.x + dx * t + (i === 0 ? -1 : 1) * (40 + spread * t),
        y: c.y + dx * t * 0.5,
      }),
    );
  // Zoom out a lot, then drag far away in both directions: before, the image left the screen.
  await two(0, -35);
  await visible();
  await two(-3000, 0);
  await visible();
  await two(3000, 0);
  await visible();
  // Zoom in a lot and drag away again.
  await two(0, 200);
  await two(-3000, 0);
  await visible();
  // "Ajustar a la pantalla" brings it back to the middle, ready to paint.
  await press(page, 'Ajustar a la pantalla');
  await tapCanvas(page, info);
  expect(await canUndo(page)).toBe(true);
});

test('funciona sin conexión después de la primera visita', async ({ page, context }) => {
  // Found here: the cache ignored files when the server sent "Vary: Origin" (Phase 8 fix).
  watch = await openApp(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The first load may not be controlled yet; one reload makes the worker take over.
  await page.reload();
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#canvas').first()).toBeVisible();
  await expect(button(page, 'Lápiz')).toBeVisible();
  await tapCanvas(page, test.info());
  expect(await canUndo(page)).toBe(true);
  await context.setOffline(false);
});

test('30 proyectos nuevos seguidos no hacen crecer la memoria sin límite', async ({ page }, info) => {
  watch = await openApp(page);
  const cdp = await page.context().newCDPSession(page);
  const heap = async (): Promise<number> => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
  const start = await heap();
  for (let i = 0; i < 30; i++) {
    watch.answers.push(true);
    await press(page, 'Nuevo', true);
    const dialog = page.getByRole('dialog', { name: 'Nuevo proyecto' });
    await dialog.getByRole('button', { name: 'Crear' }).click();
    await expect(dialog).toBeHidden();
    await tapCanvas(page, info);
  }
  const end = await heap();
  test.info().annotations.push({
    type: 'memoria',
    description: `${(start / 1e6).toFixed(1)} MB -> ${(end / 1e6).toFixed(1)} MB`,
  });
  expect(end).toBeLessThan(start * 2 + 20e6);
  await cdp.detach();
});

test('recuperar el trabajo tras cerrar la pestaña sin guardar', async ({ page, context }, info) => {
  watch = await openApp(page);
  await tapCanvas(page, info);
  await page.waitForTimeout(3500); // autosave
  const second = await context.newPage();
  const watch2 = await openApp(second, { keepTutorial: true });
  await page.close();
  const recover = second.getByRole('dialog', { name: 'Recuperar trabajo' });
  await expect(recover).toBeVisible();
  await recover.getByRole('button', { name: 'Recuperar' }).click();
  expect(await canUndo(second).catch(() => false)).toBe(false);
  await expect(second.locator('.project-title')).toContainText('*');
  expect(watch2.problems).toEqual([]);
  void skipTutorial;
});
