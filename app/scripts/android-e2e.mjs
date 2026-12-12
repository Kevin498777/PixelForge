// End-to-end check of the Android app on an emulator or a phone with USB debugging.
// Installs the debug APK, drives the app with real touches (Chrome DevTools Protocol
// through adb) and Android keys, and reads saved files back with the skill's CLI.
//
//   npm run android:debug        (build the APK first)
//   npm run android:e2e          (needs exactly one device in "adb devices")
//
// It clears the app's data and writes Documents/PixelForge/e2e-*.pixproj.zip on the
// device, so use an emulator or a phone where that is fine. See docs/ANDROID.md.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = 'com.pixelforge.app';
const ACTIVITY = `${APP}/.MainActivity`;
const DEVICE_DIR = '/sdcard/Documents/PixelForge';
const PORT = 9334;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const apk = join(root, 'app', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const cli = join(root, 'skill', 'pixelforge', 'scripts', 'pixelforge.mjs');
const work = mkdtempSync(join(tmpdir(), 'pixelforge-android-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- adb ---------------------------------------------------------------------------

function findAdb() {
  const sdk =
    process.env.ANDROID_HOME ??
    process.env.ANDROID_SDK_ROOT ??
    (process.platform === 'win32'
      ? join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk')
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Android', 'sdk')
        : join(homedir(), 'Android', 'Sdk'));
  const adb = join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
  return existsSync(adb) ? adb : 'adb';
}
const ADB = findAdb();
const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const shell = (command) => adb('shell', command);

/** Rows of the phone layout in portrait, top to bottom (see app/src/ui/mobile). */
const PHONE_ROWS = ['.m-palette', '.m-frames', '#canvas', '.m-quick', '.m-layers', '#toolbar'];

// --- results -----------------------------------------------------------------------

const results = [];
async function check(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ok    ${name} (${Date.now() - started} ms)`);
  } catch (error) {
    results.push({ name, ok: false, error: error instanceof Error ? error.message : String(error) });
    console.log(`  FALLA ${name}\n        ${error instanceof Error ? error.message : error}`);
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
async function waitFor(what, fn, timeout = 10_000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(250);
  }
  throw new Error(`tiempo agotado esperando: ${what} (último valor: ${JSON.stringify(last)})`);
}

// --- WebView through the DevTools protocol -----------------------------------------

let ws = null;
let nextId = 0;
const pending = new Map();
const problems = [];
let dialogAnswers = [];

async function connect() {
  const pid = await waitFor('proceso de la app', () => shell(`pidof ${APP}`).split(/\s+/)[0] || null, 20_000);
  const sockets = () => shell('cat /proc/net/unix').match(/webview_devtools_remote_\d+/g) ?? [];
  const socket = await waitFor('WebView depurable', () => sockets().find((s) => s.endsWith(`_${pid}`)), 20_000);
  adb('forward', `tcp:${PORT}`, `localabstract:${socket}`);
  const page = await waitFor(
    'página de la app',
    async () => {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
        return list.find((t) => t.type === 'page');
      } catch {
        return null;
      }
    },
    20_000,
  );
  ws?.close();
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      problems.push(`excepción: ${d.exception?.description?.split('\n')[0] ?? d.text}`);
    } else if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(msg.params.type)) {
      void describeArgs(msg.params.args).then((text) => {
        // Capacitor logs every rejected native call; cancelling a picker or the share sheet is expected.
        if (!/cancel/i.test(text)) problems.push(`console.error: ${text}`);
      });
    } else if (msg.method === 'Page.javascriptDialogOpening') {
      const { type, message } = msg.params;
      const answer = dialogAnswers.shift();
      if (answer === undefined) problems.push(`diálogo inesperado (${type}): ${message}`);
      void send('Page.handleJavaScriptDialog', { accept: answer !== false, promptText: String(answer ?? '') });
    }
  });
  await send('Runtime.enable');
  await send('Page.enable');
}

async function describeArgs(args) {
  const parts = await Promise.all(
    args.map(async (a) => {
      if (a.value !== undefined) return String(a.value);
      if (!a.objectId) return a.description ?? '';
      const r = await send('Runtime.callFunctionOn', {
        objectId: a.objectId,
        functionDeclaration:
          'function () { try { return JSON.stringify(this, Object.getOwnPropertyNames(this)); } catch { return String(this); } }',
        returnByValue: true,
      }).catch(() => null);
      return r?.result?.value ?? a.description ?? '';
    }),
  );
  return parts.join(' ');
}

function send(method, params = {}) {
  const id = ++nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`sin respuesta a ${method}`)), 30_000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg.result);
    });
  });
}

async function js(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(`error en la página: ${result.exceptionDetails.exception?.description?.split('\n')[0]}`);
  }
  return result.result?.value;
}

const click = (label) =>
  js(`(() => {
    const name = (b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim();
    const shown = [...document.querySelectorAll('button')].filter((b) => b.offsetParent);
    // An exact name first ("Nuevo" is not "Nuevo frame"), then a name with its shortcut, then any start.
    const label = ${JSON.stringify(label)};
    const b =
      shown.find((b) => name(b) === label) ??
      shown.find((b) => name(b).startsWith(label + ' (')) ??
      shown.find((b) => name(b).startsWith(label));
    if (!b) throw new Error('no hay botón visible ' + label);
    b.click();
  })()`);

async function canvasPoint(fx, fy) {
  return js(`(() => {
    const r = document.querySelector('#canvas').getBoundingClientRect();
    return { x: r.left + r.width * ${fx}, y: r.top + r.height * ${fy} };
  })()`);
}

/** Real touches: one or more fingers down, optionally dragged, then up. */
async function touch(points, { drag = null, hold = 30 } = {}) {
  const pts = points.map((p, i) => ({ x: p.x, y: p.y, id: i, radiusX: 4, radiusY: 4, force: 1 }));
  // All fingers land in the same event: the slow emulator must not turn a quick tap into a long one.
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts });
  if (drag) {
    for (let step = 1; step <= 8; step++) {
      const moved = pts.map((p, i) => ({ ...p, ...drag(points[i], step / 8) }));
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: moved });
    }
  }
  await sleep(hold);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(150);
}

const canUndo = () => js(`!document.querySelector('button[aria-label^="Deshacer"]').disabled`);
const canRedo = () => js(`!document.querySelector('button[aria-label^="Rehacer"]').disabled`);
const openDialogs = () => js(`[...document.querySelectorAll('dialog')].filter((d) => d.open).length`);
const foreground = () =>
  shell('dumpsys activity activities').match(/topResumedActivity=ActivityRecord\{\S+ \S+ (\S+)/)?.[1] ?? '';
const key = async (name) => {
  shell(`input keyevent ${name}`);
  await sleep(600);
};

/** Back out of a system screen (share sheet, file picker); some need more than one press. */
async function backToApp() {
  for (let i = 0; i < 4 && !foreground().includes(APP); i++) await key('KEYCODE_BACK');
  await waitFor('de vuelta en la app', () => foreground().includes(APP), 5_000);
}

async function launch({ fresh = false } = {}) {
  if (fresh) shell(`pm clear ${APP}`);
  shell(`am start -W -n ${ACTIVITY}`);
  await connect();
  await waitFor('editor dibujado', () =>
    js(`!!document.querySelector('#canvas') && document.readyState === 'complete'`),
  );
  await sleep(800);
}

/** Saves through the app with "Guardar" and returns the skill CLI's info of the file on the device. */
async function saveAndRead(name) {
  shell(`rm -f "${DEVICE_DIR}/${name}.pixproj.zip"`);
  await js(`document.querySelector('.project-title') && 0`);
  await click('Guardar');
  const file = `${DEVICE_DIR}/${name}.pixproj.zip`;
  // Written completely once it exists and its size stops changing.
  let lastSize = -1;
  await waitFor(
    `archivo ${file} completo`,
    async () => {
      const size = Number(shell(`stat -c %s "${file}" 2>/dev/null || echo -1`));
      const done = size > 0 && size === lastSize;
      lastSize = size;
      return done;
    },
    10_000,
  );
  const local = join(work, `${name}.zip`);
  adb('pull', file, local);
  const info = JSON.parse(execFileSync(process.execPath, [cli, 'info', local, '--json'], { encoding: 'utf8' }));
  const validate = execFileSync(process.execPath, [cli, 'validate', local], { encoding: 'utf8' });
  assert(/válido|ok/i.test(validate), `el archivo guardado no es válido: ${validate}`);
  return info;
}
const painted = (info) => info.layers.reduce((sum, layer) => sum + layer.pixels, 0);

async function renameProject(name) {
  // The project name comes from "Nuevo"; renaming through the title keeps the test independent of dialogs.
  await js(`(() => {
    const title = document.querySelector('.project-title');
    if (!title) throw new Error('no hay título de proyecto');
  })()`);
  dialogAnswers.push(true);
  await click('Nuevo');
  await waitFor('diálogo Nuevo', async () => (await openDialogs()) > 0);
  await js(`(() => {
    const d = [...document.querySelectorAll('dialog')].find((d) => d.open);
    const name = d.querySelector('input[type="text"], input:not([type])');
    name.value = ${JSON.stringify(name)};
    name.dispatchEvent(new Event('input', { bubbles: true }));
    const size = d.querySelectorAll('input[type="number"]');
    if (size[0]) { size[0].value = '16'; size[0].dispatchEvent(new Event('input', { bubbles: true })); }
    if (size[1]) { size[1].value = '16'; size[1].dispatchEvent(new Event('input', { bubbles: true })); }
    d.querySelector('form').requestSubmit();
  })()`);
  await waitFor('diálogo cerrado', async () => (await openDialogs()) === 0);
  dialogAnswers = [];
}

// --- the checks ----------------------------------------------------------------------

async function main() {
  console.log(`adb: ${ADB}`);
  const devices = adb('devices')
    .split('\n')
    .slice(1)
    .filter((l) => /\tdevice$/.test(l));
  // With several devices, ANDROID_SERIAL (read by adb itself) picks one.
  assert(
    devices.length === 1 || !!process.env.ANDROID_SERIAL,
    `se necesita exactamente un dispositivo conectado, o elegir uno con ANDROID_SERIAL (hay ${devices.length})`,
  );
  assert(existsSync(apk), `falta el APK: ${apk}. Compílalo con npm run android:debug`);
  await waitFor('arranque de Android', () => shell('getprop sys.boot_completed') === '1', 180_000);
  shell('settings put system accelerometer_rotation 0');
  shell('settings put system user_rotation 0');
  shell(`mkdir -p ${DEVICE_DIR}`);
  shell(`rm -f ${DEVICE_DIR}/e2e-*.pixproj.zip`);
  adb('install', '-r', apk);
  shell('logcat -c');
  console.log('Pruebas:');

  await check('abre sin errores y oculta la pantalla de carga', async () => {
    await launch({ fresh: true });
    assert(foreground().includes(APP), `la app no está al frente: ${foreground()}`);
    const size = await js(`[innerWidth, innerHeight]`);
    assert(size[0] > 300 && size[1] > 300, `ventana muy chica: ${size}`);
  });

  await check('la primera vez muestra el tutorial y se recorre con toques', async () => {
    const tutorialOpen = () => js(`!!document.querySelector('dialog[aria-label="Tutorial"]')?.open`);
    await waitFor('tutorial abierto', tutorialOpen);
    for (let step = 0; step < 8 && (await tutorialOpen()); step++) {
      const point = await js(`(() => {
        const b = document.querySelector('dialog[aria-label="Tutorial"] button:last-child');
        const r = b.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      await touch([point]);
      await sleep(300);
    }
    assert(!(await tutorialOpen()), 'el tutorial no se cerró con Siguiente y Empezar');
    assert((await js(`localStorage.getItem('pixelforge.tutorialVisto')`)) === '1', 'no recuerda que ya se vio');
  });

  await check('un toque con el lápiz pinta y se guarda en Documentos/PixelForge', async () => {
    await renameProject('e2e-lapiz');
    await click('Lápiz');
    await touch([await canvasPoint(0.5, 0.5)]);
    assert(await canUndo(), 'después de pintar no se puede deshacer');
    const info = await saveAndRead('e2e-lapiz');
    assert(painted(info) === 1, `se esperaba 1 píxel pintado, hay ${painted(info)}`);
    assert(info.width === 16 && info.height === 16, `tamaño ${info.width}x${info.height}`);
  });

  await check('tocar con dos dedos deshace y con tres rehace', async () => {
    const a = await canvasPoint(0.3, 0.5);
    const b = await canvasPoint(0.7, 0.5);
    const c = await canvasPoint(0.5, 0.3);
    await touch([a, b]);
    assert(!(await canUndo()), 'el toque de dos dedos no deshizo');
    assert(await canRedo(), 'no quedó nada para rehacer');
    await touch([a, b, c]);
    assert(await canUndo(), 'el toque de tres dedos no rehízo');
  });

  await check('balde + segundo dedo (zoom) no rellena ni deshace lo anterior', async () => {
    await click('Balde');
    const before = (await saveAndRead('e2e-lapiz')).layers;
    const a = await canvasPoint(0.4, 0.5);
    const b = await canvasPoint(0.6, 0.5);
    await touch([a, b], { drag: (p, t) => ({ x: p.x + (p.x < 500 ? -60 : 60) * t, y: p.y }), hold: 50 });
    const after = (await saveAndRead('e2e-lapiz')).layers;
    assert(JSON.stringify(after) === JSON.stringify(before), `cambió el dibujo: ${JSON.stringify(after)}`);
    await click('Ajustar');
  });

  await check('pellizcar dentro y fuera del lienzo no agranda la página ni saca los paneles', async () => {
    // Before the fix the WebView zoomed the whole page (scale 5) and the panels left the screen.
    const centerOf = (selector) =>
      js(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 25) };
      })()`);
    for (const selector of PHONE_ROWS) {
      const c = await centerOf(selector);
      const fingers = [
        { x: c.x - 20, y: c.y },
        { x: c.x + 20, y: c.y },
      ];
      await touch(fingers, { drag: (p, t) => ({ x: p.x + (p.x < c.x ? -120 : 120) * t, y: p.y }), hold: 50 });
      const scale = await js('visualViewport.scale');
      assert(scale === 1, `pellizco sobre ${selector}: la página quedó a escala ${scale}`);
    }
    const fits = await js(`${JSON.stringify(PHONE_ROWS)}.map((s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return r.width > 0 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
    })`);
    assert(fits.every(Boolean), `un panel quedó fuera de la pantalla: ${fits}`);
    await click('Ajustar');
  });

  await check('pellizcar y arrastrar con dos dedos lejos no deja el lienzo fuera de la pantalla', async () => {
    const coverage = () =>
      js(`(() => {
        const c = document.querySelector('#canvas');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let image = 0;
        for (let i = 0; i < d.length; i += 28) {
          if (d[i] === 0x69 && d[i + 1] === 0x6c && d[i + 2] === 0x70) image++; // PAPER in renderer.ts
        }
        return image / (d.length / 28);
      })()`);
    const c = await canvasPoint(0.5, 0.5);
    const two = (dx, spread) =>
      touch(
        [
          { x: c.x - 40, y: c.y },
          { x: c.x + 40, y: c.y },
        ],
        { drag: (p, t) => ({ x: p.x + dx * t + (p.x < c.x ? -spread : spread) * t, y: p.y + dx * t * 0.5 }), hold: 30 },
      );
    for (const [dx, spread] of [
      [0, -35],
      [-3000, 0],
      [3000, 0],
      [0, 200],
      [-3000, 0],
    ]) {
      await two(dx, spread);
      const seen = await coverage();
      assert(seen > 0.002, `tras mover ${dx} px y pellizcar ${spread} px el lienzo no se ve (${seen})`);
    }
    await click('Ajustar');
  });

  await check('las pestañas ocultan la paleta y las filas de abajo y el lienzo gana el espacio', async () => {
    const stageHeight = () => js(`document.querySelector('.stage').getBoundingClientRect().height`);
    const tapButton = async (label) => {
      const p = await js(`(() => {
        const b = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(label)}));
        const r = b.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      await touch([p]);
      await sleep(300);
    };
    const start = await stageHeight();
    await tapButton('Mostrar u ocultar la paleta');
    await tapButton('Mostrar u ocultar las capas');
    const folded = await stageHeight();
    const hidden = await js(
      `['.m-palette', '.m-frames', '.m-layers', '#toolbar'].every((s) => !document.querySelector(s).offsetParent)`,
    );
    assert(hidden, 'las filas no se ocultaron');
    assert(folded > start + 150, `el lienzo no ganó espacio: ${start} -> ${folded}`);
    await tapButton('Mostrar u ocultar la paleta');
    await tapButton('Mostrar u ocultar las capas');
    const back = await stageHeight();
    assert(Math.abs(back - start) < 2, `al mostrar de nuevo el lienzo no volvió a su tamaño: ${back} vs ${start}`);
  });

  await check('balde con un toque rellena todo el lienzo vacío', async () => {
    await renameProject('e2e-balde');
    await click('Balde');
    await touch([await canvasPoint(0.5, 0.5)]);
    assert(painted(await saveAndRead('e2e-balde')) === 256, 'no rellenó los 256 píxeles');
  });

  await check('Atrás cierra un diálogo abierto y la app sigue al frente', async () => {
    await click('Exportar');
    await waitFor('diálogo Exportar', async () => (await openDialogs()) === 1);
    await key('KEYCODE_BACK');
    assert((await openDialogs()) === 0, 'el diálogo sigue abierto');
    assert(foreground().includes(APP), 'Atrás cerró la app en vez del diálogo');
  });

  await check('Atrás quita la selección antes de salir', async () => {
    // Ctrl+A selects the whole canvas (same as the "Seleccionar todo" shortcut).
    await send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'a',
      code: 'KeyA',
      modifiers: 2,
      windowsVirtualKeyCode: 65,
    });
    await send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'a',
      code: 'KeyA',
      modifiers: 2,
      windowsVirtualKeyCode: 65,
    });
    await sleep(300);
    const selected = await js(`document.querySelector('#status, .status')?.textContent ?? ''`);
    await key('KEYCODE_BACK');
    assert(foreground().includes(APP), `Atrás salió de la app con una selección activa (${selected})`);
  });

  await check('Atrás sin nada abierto manda la app al fondo y al volver el dibujo sigue', async () => {
    await key('KEYCODE_BACK');
    await waitFor('app en segundo plano', () => !foreground().includes(APP), 5_000);
    shell(`am start -W -n ${ACTIVITY}`);
    await sleep(1000);
    await connect();
    assert(await canUndo(), 'al volver se perdió el historial (la app se reinició)');
  });

  await check('Android cierra la app en segundo plano y al volver ofrece recuperar el trabajo', async () => {
    await click('Borrador');
    // The image sits in the middle of the canvas element: touch its center.
    await touch([await canvasPoint(0.5, 0.5)]);
    await sleep(Number(process.env.E2E_WAIT ?? 500));
    shell('input keyevent KEYCODE_HOME');
    await sleep(2000); // the copy is written when the app goes to the background
    // What Android does to a background app when it needs memory (or the user swipes it away).
    shell(`am kill ${APP}`);
    if (shell(`pidof ${APP} || true`) !== '') shell(`am force-stop ${APP}`);
    await waitFor('proceso terminado', () => shell(`pidof ${APP} || true`) === '', 10_000);
    await launch();
    await waitFor('diálogo Recuperar', async () => (await openDialogs()) === 1, 10_000);
    await click('Recuperar');
    await waitFor('recuperado', async () => (await openDialogs()) === 0);
    const info = await saveAndRead('e2e-balde');
    assert(painted(info) === 255, `el trabajo recuperado no coincide (${painted(info)} píxeles)`);
  });

  await check('girar a horizontal y volver no rompe nada', async () => {
    shell('settings put system user_rotation 1');
    await waitFor('horizontal', () => js('innerWidth > innerHeight'), 8_000);
    // Landscape keeps the old layout: top bar and timeline, no phone rows.
    // The layout follows the rotation a moment after the size changes.
    const landscape = await waitFor(
      'diseño horizontal',
      async () => {
        const v = await js(`[
      !!document.querySelector('.app > #topbar')?.offsetParent,
      !!document.querySelector('#timeline')?.offsetParent,
      !document.querySelector('.m-palette')?.offsetParent,
    ]`);
        return v.every(Boolean) ? v : null;
      },
      5_000,
    ).catch(() => [false]);
    assert(landscape.every(Boolean), `en horizontal no está el diseño anterior: ${landscape}`);
    await touch([await canvasPoint(0.5, 0.5)]);
    shell('settings put system user_rotation 0');
    await waitFor('vertical', () => js('innerWidth < innerHeight'), 8_000);
    // Back in portrait every row of the phone layout fits on screen.
    const fits = await js(`${JSON.stringify(PHONE_ROWS)}.map((s) => {
      const r = document.querySelector(s)?.getBoundingClientRect();
      return !!r && r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
    })`);
    assert(fits.every(Boolean), `no entra en pantalla (filas del diseño de celular): ${fits}`);
  });

  await check('pantalla completa esconde las barras y las devuelve', async () => {
    const before = await js('innerHeight');
    await click('Pantalla completa');
    const taller = await waitFor('más alto', async () => ((await js('innerHeight')) > before ? true : null), 5_000);
    assert(taller, 'no cambió la altura');
    await click('Pantalla completa');
    await waitFor('altura original', async () => (await js('innerHeight')) === before, 5_000);
  });

  await check('Exportar proyecto abre Compartir y cancelar no muestra errores', async () => {
    await click('Exportar');
    await waitFor('diálogo Exportar', async () => (await openDialogs()) === 1);
    await js(`(() => {
      const d = [...document.querySelectorAll('dialog')].find((d) => d.open);
      const select = d.querySelector('select');
      select.value = 'project';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      d.querySelector('form').requestSubmit();
    })()`);
    await waitFor('menú Compartir', () => /chooser|Resolver|sharesheet|intentresolver/i.test(foreground()), 10_000);
    await backToApp();
  });

  await check('Abrir muestra el selector de archivos y cancelar no muestra errores', async () => {
    dialogAnswers.push(true); // "¿Descartar cambios?" if the drawing has unsaved changes
    await click('Abrir');
    await waitFor('selector de archivos', () => /documentsui|DocumentsActivity|picker/i.test(foreground()), 10_000);
    await backToApp();
    dialogAnswers = [];
  });

  await check('Recientes recuerda el archivo de Documentos: Guardar vuelve a escribirlo', async () => {
    await renameProject('e2e-reciente');
    await click('Lápiz');
    await touch([await canvasPoint(0.5, 0.5)]);
    assert(painted(await saveAndRead('e2e-reciente')) === 1, 'no se guardó el primer píxel');
    await renameProject('e2e-otro');
    await click('Recientes');
    await waitFor('lista de recientes', async () => (await openDialogs()) === 1);
    await js(`(() => {
      const d = [...document.querySelectorAll('dialog')].find((d) => d.open);
      const item = [...d.querySelectorAll('.recent-open')].find((b) => /e2e-reciente/.test(b.textContent));
      if (!item) throw new Error('e2e-reciente no está en Recientes');
      item.click();
    })()`);
    await waitFor('recientes cerrado', async () => (await openDialogs()) === 0);
    await click('Lápiz');
    await touch([await canvasPoint(0.3, 0.3)]);
    await touch([await canvasPoint(0.45, 0.45)]);
    // No "¿Reemplazar?" question: it is the same file. An unexpected dialog is reported as a problem.
    const info = await saveAndRead('e2e-reciente');
    assert(painted(info) >= 2, `Guardar no actualizó Documentos/PixelForge/e2e-reciente (${painted(info)} píxeles)`);
  });

  await check('30 proyectos nuevos seguidos no hacen crecer la memoria sin límite', async () => {
    const heap = async () => {
      await send('HeapProfiler.collectGarbage').catch(() => undefined);
      return (await send('Runtime.getHeapUsage')).usedSize;
    };
    await renameProject('e2e-mem');
    const start = await heap();
    for (let i = 0; i < 30; i++) {
      dialogAnswers.push(true);
      await click('Nuevo');
      await js(`[...document.querySelectorAll('dialog')].find((d) => d.open)?.querySelector('form').requestSubmit()`);
      await sleep(80);
      await touch([await canvasPoint(0.5, 0.5)], { hold: 5 });
    }
    dialogAnswers = [];
    const end = await heap();
    console.log(`        heap JS: ${(start / 1e6).toFixed(1)} MB -> ${(end / 1e6).toFixed(1)} MB`);
    assert(end < start * 2 + 20e6, `la memoria creció de ${start} a ${end} bytes`);
  });

  await check('sin errores en la consola ni excepciones durante todo el recorrido', async () => {
    assert(problems.length === 0, problems.join('\n        '));
  });

  await check('sin cierres forzados ni "la app no responde"', async () => {
    const log = adb('logcat', '-d', '-b', 'crash,system', '-v', 'brief');
    const bad = log
      .split('\n')
      .filter((l) => /FATAL EXCEPTION|ANR in com\.pixelforge|Force finishing.*pixelforge/.test(l));
    assert(bad.length === 0, bad.slice(0, 5).join('\n        '));
  });
}

try {
  await main();
} catch (error) {
  results.push({ name: 'preparación', ok: false, error: String(error) });
  console.error(error);
} finally {
  ws?.close();
  try {
    adb('forward', '--remove', `tcp:${PORT}`);
    shell('settings put system accelerometer_rotation 1');
  } catch {
    // device gone
  }
  rmSync(work, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} de ${results.length} pruebas pasaron.`);
if (failed.length > 0) process.exit(1);
