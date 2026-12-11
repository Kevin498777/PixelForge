// The phone layout in portrait: palette and frames on top, floating move and zoom
// buttons, layers and two rows of tools below. Desktop and landscape keep the old layout.
import { expect, test, type Page } from '@playwright/test';
import { button, canvasPoint, isMobile, openApp, press, tapCanvas, type Watch } from './helpers';

let watch: Watch;

test.afterEach(() => {
  expect(watch?.problems ?? [], 'errores en la página').toEqual([]);
});

const zoomLabel = (page: Page) => page.locator('.zoom-label').textContent();

test('celular en vertical: filas en orden y dentro de la pantalla', async ({ page }, info) => {
  test.skip(!isMobile(info), 'solo celular');
  watch = await openApp(page);
  const rows = ['.m-palette', '.m-frames', '.stage', '.m-quick', '.m-layers', '#toolbar'];
  let bottom = 0;
  for (const selector of rows) {
    const box = (await page.locator(selector).boundingBox())!;
    expect(box, selector).not.toBeNull();
    expect(box.y, `${selector} va debajo de la fila anterior`).toBeGreaterThanOrEqual(bottom - 1);
    await expect(page.locator(selector), selector).toBeInViewport({ ratio: 0.95 });
    bottom = box.y + box.height;
  }
  await expect(page.locator('#timeline')).toBeHidden();
  await expect(page.locator('.m-frames')).toContainText('Fotograma 1 / 1');
  // Two rows of tools, the active one marked.
  const tops = await page
    .locator('#toolbar .icon-button')
    .evaluateAll((buttons) => [...new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top)))].length);
  expect(tops).toBe(2);
  await expect(button(page, 'Lápiz')).toHaveClass(/active/);
  // Every button of the layout keeps the 44 px touch size.
  const small = await page
    .locator('.m-palette button, .m-frames button, .m-quick button, .m-layers button, #toolbar button, .m-float')
    .evaluateAll(
      (buttons) =>
        buttons.map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0 && (r.width < 44 || r.height < 44))
          .length,
    );
  expect(small).toBe(0);
});

test('paleta, fotogramas, capas y visibilidad desde las franjas', async ({ page }, info) => {
  test.skip(!isMobile(info), 'solo celular');
  watch = await openApp(page);
  const swatches = page.locator('.m-swatch');
  await swatches.nth(3).click();
  await expect(swatches.nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(swatches.first()).toHaveAttribute('aria-pressed', 'false');

  await button(page, 'Nuevo frame').click();
  await expect(page.locator('.m-frames')).toContainText('Fotograma 2 / 2');
  await expect(page.locator('.m-frames .m-thumb')).toHaveCount(2);
  await page.locator('.m-frames .m-thumb').first().click();
  await expect(page.locator('.m-frames')).toContainText('Fotograma 1 / 2');

  await button(page, 'Nueva capa').click();
  await expect(page.locator('.m-layers .m-thumb')).toHaveCount(2);
  await expect(page.locator('.m-layer-label')).toHaveText('Capa 2');
  await page.locator('.m-layers .m-thumb').last().click();
  await expect(page.locator('.m-layer-label')).toHaveText('Capa 1');

  await button(page, 'Mostrar u ocultar la capa').click();
  await expect(page.locator('.m-layers .m-thumb.hidden-layer')).toHaveCount(1);
  await button(page, 'Deshacer').click();
  await expect(page.locator('.m-layers .m-thumb.hidden-layer')).toHaveCount(0);

  // Painting shows up in the frame thumbnail and can be undone from the tool rows.
  await tapCanvas(page, info);
  await expect(button(page, 'Deshacer')).toBeEnabled();
});

test('botones flotantes: arrastrar la lupa hace zoom, tocarla ajusta, arrastrar la cruz mueve', async ({
  page,
}, info) => {
  test.skip(!isMobile(info), 'solo celular');
  watch = await openApp(page);
  const fitted = await zoomLabel(page);
  const drag = async (name: string, dx: number, dy: number) => {
    const box = (await button(page, name).boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
  };
  await drag('Lupa', 0, -150);
  await expect.poll(() => zoomLabel(page)).not.toBe(fitted);
  await button(page, 'Lupa').click();
  await expect.poll(() => zoomLabel(page)).toBe(fitted);

  const before = await canvasPoint(page);
  const pixelAt = () =>
    page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id ?? '', { x: before.x, y: before.y });
  expect(await pixelAt()).toBe('canvas');
  // Moving the canvas changes where the image is: a tap that painted the middle now misses it.
  await drag('Desplazar el lienzo', 2000, 0);
  await tapCanvas(page, info);
  await expect(button(page, 'Deshacer')).toBeDisabled();
});

test('Nuevo, Abrir y Guardar están en el panel, donde estaba la paleta; la línea de tiempo es una hoja', async ({
  page,
}, info) => {
  test.skip(!isMobile(info), 'solo celular');
  watch = await openApp(page);
  // The palette is on top of the screen; the file actions moved into the panel, before its palette.
  await expect(page.locator('.m-palette')).toBeInViewport();
  const order = await page.evaluate(() => {
    const panel = document.querySelector('#side-panel');
    return [...(panel?.children ?? [])].map((c) => c.id);
  });
  expect(order.indexOf('topbar')).toBeGreaterThanOrEqual(0);
  expect(order.indexOf('topbar')).toBe(order.indexOf('palette-panel') - 1);
  await button(page, 'Menú').click();
  for (const name of ['Nuevo', 'Abrir', 'Guardar', 'Recientes']) {
    await expect(page.locator('#topbar').getByRole('button', { name, exact: true })).toBeInViewport();
  }
  // An action closes the panel again.
  await button(page, 'Acercar').click();
  await expect(page.locator('.app')).not.toHaveClass(/panel-open/);

  await button(page, 'Línea de tiempo: duplicar').click();
  await expect(page.locator('#timeline')).toBeVisible();
  await press(page, 'Duplicar frame');
  await expect(page.locator('.m-frames')).toContainText('Fotograma 2 / 2');
  await button(page, 'Línea de tiempo: duplicar').click();
  await expect(page.locator('#timeline')).toBeHidden();
});

test('escritorio y celular en horizontal mantienen el diseño anterior', async ({ page }, info) => {
  if (isMobile(info)) await page.setViewportSize({ width: 860, height: 400 });
  watch = await openApp(page);
  await expect(page.locator('#topbar')).toBeVisible();
  await expect(page.locator('#timeline')).toBeVisible();
  for (const selector of ['.m-palette', '.m-frames', '.m-quick', '.m-layers', '.m-float']) {
    await expect(page.locator(selector).first(), selector).toBeHidden();
  }
});
