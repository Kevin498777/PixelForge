import { expect, type Page, type TestInfo } from '@playwright/test';

/** Problems seen by the page: uncaught exceptions, console errors and unexpected dialogs. */
export interface Watch {
  problems: string[];
  dialogs: string[];
  /** Answers for the next confirm/prompt dialogs (true accepts, a string fills a prompt). */
  answers: (boolean | string)[];
}

export async function openApp(page: Page, { keepTutorial = false } = {}): Promise<Watch> {
  const watch: Watch = { problems: [], dialogs: [], answers: [] };
  page.on('pageerror', (error) => watch.problems.push(`excepción: ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') watch.problems.push(`console.error: ${msg.text()}`);
  });
  page.on('dialog', (dialog) => {
    watch.dialogs.push(`${dialog.type()}: ${dialog.message()}`);
    const answer = watch.answers.shift();
    if (answer === false) void dialog.dismiss();
    else void dialog.accept(typeof answer === 'string' ? answer : undefined);
  });
  await page.goto('./');
  await expect(page.locator('#canvas').first()).toBeVisible();
  if (!keepTutorial) await skipTutorial(page);
  return watch;
}

export async function skipTutorial(page: Page): Promise<void> {
  const tutorial = page.getByRole('dialog', { name: 'Tutorial' });
  await expect(tutorial).toBeVisible();
  await tutorial.getByRole('button', { name: 'Saltar' }).click();
  await expect(tutorial).toBeHidden();
}

export const isMobile = (info: TestInfo): boolean => info.project.name === 'celular';

/** A button by the start of its accessible name (labels include the shortcut, e.g. "Lápiz (B)"). */
export const button = (page: Page, name: string, exact = false) =>
  page.getByRole('button', { name: nameRegex(name, exact) }).first();

/** "Nuevo" needs exact = true, or "Nuevo frame" would match too. */
function nameRegex(name: string, exact = false): RegExp {
  return new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${exact ? '( \\(|$)' : ''}`);
}

const panelOpen = (page: Page) => page.locator('.app').evaluate((app) => app.classList.contains('panel-open'));

/**
 * Clicks a button by name. On the phone layout some buttons live in the side
 * panel (the file actions) or in the timeline sheet: those are opened first.
 */
export async function press(page: Page, name: string, exact = false): Promise<void> {
  const inside = (selector: string) =>
    page
      .locator(selector)
      .getByRole('button', { name: nameRegex(name, exact), includeHidden: true })
      .count();
  const phonePortrait = await page.locator('.m-palette').isVisible();
  const first = button(page, name, exact);
  const inPanel = (await first.count()) > 0 && (await first.evaluate((b) => !!b.closest('#side-panel')));
  if (phonePortrait && inPanel && !(await panelOpen(page))) {
    // File actions live in the side panel there; "Menú" opens it.
    await button(page, 'Menú').click();
    await expect.poll(() => panelOpen(page)).toBe(true);
  } else if (!(await first.isVisible()) && (await inside('#timeline')) > 0) {
    await button(page, 'Línea de tiempo: duplicar').click();
  }
  // With the drawer open it covers the rows below: use its own copy of the button.
  const inDrawer = page
    .locator('#side-panel')
    .getByRole('button', { name: nameRegex(name, exact) })
    .first();
  if (phonePortrait && (await panelOpen(page)) && (await inDrawer.count()) > 0) {
    await inDrawer.click();
    // Actions close the drawer: wait until it has slid away and no longer covers the canvas.
    if (!(await panelOpen(page))) await expect(page.locator('#side-panel')).not.toBeInViewport();
  } else await button(page, name, exact).click();
}

/** Opens the side panel drawer on phones (on desktop it is always visible). */
export async function showPanel(page: Page, info: TestInfo): Promise<void> {
  if (!isMobile(info)) return;
  if (!(await panelOpen(page))) await button(page, 'Más: color').click();
  await expect.poll(() => panelOpen(page)).toBe(true);
}
export async function hidePanel(page: Page, info: TestInfo): Promise<void> {
  if (!isMobile(info)) return;
  // With the drawer open, its backdrop covers the page: tapping it closes the drawer.
  if (await panelOpen(page)) {
    // The drawer covers the right side; the uncovered strip on the left closes it.
    await page.locator('.drawer-backdrop').click({ position: { x: 20, y: 300 } });
    await expect.poll(() => panelOpen(page)).toBe(false);
  }
}

/** Point on the canvas element as a fraction of its size. */
export async function canvasPoint(page: Page, fx = 0.5, fy = 0.5): Promise<{ x: number; y: number }> {
  const box = await page.locator('#canvas').first().boundingBox();
  if (!box) throw new Error('no hay lienzo');
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
}

/** One tap or click on the canvas: touch on phones, mouse on desktop. */
export async function tapCanvas(page: Page, info: TestInfo, fx = 0.5, fy = 0.5): Promise<void> {
  const p = await canvasPoint(page, fx, fy);
  if (isMobile(info)) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/** A drag across the canvas. */
export async function dragCanvas(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const a = await canvasPoint(page, ...from);
  const b = await canvasPoint(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
}

/** Raw multi-finger touches through the DevTools protocol (Chromium/Edge). */
export async function multiTouch(
  page: Page,
  fingers: { x: number; y: number }[],
  move?: (i: number, t: number) => { x: number; y: number },
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const points = fingers.map((p, id) => ({ ...p, id, radiusX: 4, radiusY: 4, force: 1 }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
  if (move) {
    for (let step = 1; step <= 8; step++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: points.map((p, i) => ({ ...p, ...move(i, step / 8) })),
      });
    }
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

export const canUndo = (page: Page) => button(page, 'Deshacer').isEnabled();
export const canRedo = (page: Page) => button(page, 'Rehacer').isEnabled();

/** Share of the canvas showing the image (its transparent checkerboard), from 0 to 1. */
export async function imageCoverage(page: Page): Promise<number> {
  return page.locator('#canvas').evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!data) return 0;
    let image = 0;
    for (let i = 0; i < data.length; i += 4 * 7) {
      // Checkerboard squares are #5a5d66 and #44464e (renderer.ts).
      const r = data[i] ?? 0;
      if ((r === 0x5a && data[i + 1] === 0x5d) || (r === 0x44 && data[i + 1] === 0x46)) image++;
    }
    return image / (data.length / (4 * 7));
  });
}
