import { TOOLS } from '../tools';
import { el } from './dom';

/** Shortcuts other than the tools' own keys (those come from TOOLS, so they never go out of date). */
export const SHORTCUTS: readonly [string, string][] = [
  ['Ctrl+Z / Ctrl+Y', 'Deshacer / rehacer (también Ctrl+Mayús+Z)'],
  ['Ctrl+N / Ctrl+O / Ctrl+S', 'Nuevo / abrir / guardar'],
  ['Ctrl+I / Ctrl+E', 'Importar / exportar'],
  ['Ctrl+C / Ctrl+X / Ctrl+V', 'Copiar / cortar / pegar la selección'],
  ['Ctrl+A / Ctrl+D', 'Seleccionar todo / quitar la selección'],
  ['Supr o Retroceso', 'Borrar lo seleccionado'],
  ['Esc', 'Soltar o cancelar la selección; cerrar diálogos'],
  ['X', 'Intercambiar color principal y secundario'],
  ['[ y ]', 'Pincel más chico / más grande'],
  ['+ / - / 0', 'Acercar / alejar / ajustar a la pantalla'],
  ['Clic derecho + arrastrar', 'Mover el lienzo (también con Espacio o con la rueda presionada)'],
  ['Ctrl + clic', 'Pintar con el color secundario (X intercambia los dos colores)'],
  [', y .', 'Frame anterior / siguiente'],
  ['Enter', 'Reproducir / pausar'],
  ['?', 'Esta ayuda'],
];

export const GESTURES: readonly [string, string][] = [
  ['Un dedo', 'Dibujar con la herramienta elegida'],
  ['Dos dedos: pellizcar y arrastrar', 'Zoom y mover la vista'],
  ['Tocar con dos dedos', 'Deshacer'],
  ['Tocar con tres dedos', 'Rehacer'],
  ['Botón Atrás (Android)', 'Cierra el diálogo, el panel o la selección; si no hay nada, manda la app al fondo'],
];

const TUTORIAL: readonly [string, string][] = [
  [
    'Bienvenida a PixelForge',
    'Un editor de pixel art y animación que funciona sin conexión. Todo se guarda solo en este dispositivo mientras trabajas.',
  ],
  [
    'Dibujar',
    'Elige una herramienta a la izquierda (lápiz, balde, formas, selección...) y un color en el panel. En el celular, el panel se abre con el botón de la esquina.',
  ],
  [
    'Animar',
    'Abajo está la línea de tiempo: agrega frames, cambia su duración, usa papel cebolla y reproduce. Las capas están en el panel.',
  ],
  [
    'Guardar y compartir',
    'Guardar crea un proyecto .pixproj (carpeta o .zip) que también puede leer la skill de Claude. Exportar da PNG, spritesheet, GIF o video.',
  ],
  ['Ayuda', 'Los atajos de teclado y los gestos están en el botón de ayuda (?) de la barra superior.'],
];

const TUTORIAL_KEY = 'pixelforge.tutorialVisto';

function table(rows: readonly [string, string][]): HTMLTableElement {
  return el(
    'table',
    { class: 'help-table' },
    el('tbody', {}, ...rows.map(([keys, what]) => el('tr', {}, el('th', { scope: 'row' }, keys), el('td', {}, what)))),
  );
}

/** "Atajos y gestos" dialog plus the first-run tutorial. */
export function createHelpDialog(): { open: () => void; openTutorial: () => void; maybeShowTutorial: () => void } {
  const toolRows: [string, string][] = TOOLS.map((tool) => [tool.shortcut.toUpperCase(), tool.label]);
  const close = el('button', { type: 'submit', class: 'text-button primary' }, 'Cerrar');
  const tutorialButton = el('button', { type: 'button', class: 'text-button' }, 'Ver el tutorial');
  const help = el(
    'dialog',
    { class: 'dialog dialog-wide', 'aria-label': 'Atajos y gestos' },
    el(
      'form',
      { method: 'dialog' },
      el('h2', {}, 'Atajos y gestos'),
      el(
        'div',
        { class: 'help-columns' },
        el('section', {}, el('h3', {}, 'Herramientas'), table(toolRows)),
        el('section', {}, el('h3', {}, 'Teclado'), table(SHORTCUTS)),
        el('section', {}, el('h3', {}, 'Pantalla táctil'), table(GESTURES)),
      ),
      el('div', { class: 'dialog-actions' }, tutorialButton, close),
    ),
  );

  let step = 0;
  const stepTitle = el('h2', {});
  const stepText = el('p', {});
  const counter = el('p', { class: 'hint' });
  const back = el('button', { type: 'button', class: 'text-button' }, 'Anterior');
  const skip = el('button', { type: 'button', class: 'text-button' }, 'Saltar');
  const next = el('button', { type: 'button', class: 'text-button primary' }, 'Siguiente');
  const tutorial = el(
    'dialog',
    { class: 'dialog', 'aria-label': 'Tutorial' },
    stepTitle,
    stepText,
    counter,
    el('div', { class: 'dialog-actions' }, skip, back, next),
  );
  const show = (): void => {
    const [title, text] = TUTORIAL[step] ?? ['', ''];
    stepTitle.textContent = title;
    stepText.textContent = text;
    counter.textContent = `${step + 1} de ${TUTORIAL.length}`;
    back.disabled = step === 0;
    next.textContent = step === TUTORIAL.length - 1 ? 'Empezar' : 'Siguiente';
  };
  const finish = (): void => {
    try {
      localStorage.setItem(TUTORIAL_KEY, '1');
    } catch {
      // Storage blocked: it will show again next time, nothing else breaks.
    }
    tutorial.close();
  };
  back.addEventListener('click', () => {
    step = Math.max(0, step - 1);
    show();
  });
  next.addEventListener('click', () => {
    if (step === TUTORIAL.length - 1) finish();
    else {
      step++;
      show();
    }
  });
  skip.addEventListener('click', finish);
  // Esc or Back also counts as "seen".
  tutorial.addEventListener('close', () => {
    try {
      localStorage.setItem(TUTORIAL_KEY, '1');
    } catch {
      // see above
    }
  });
  document.body.append(help, tutorial);

  const openTutorial = (): void => {
    step = 0;
    show();
    if (!tutorial.open) tutorial.showModal();
  };
  tutorialButton.addEventListener('click', () => {
    help.close();
    openTutorial();
  });

  return {
    open: () => {
      if (!help.open) help.showModal();
    },
    openTutorial,
    maybeShowTutorial: () => {
      let seen: boolean;
      try {
        seen = localStorage.getItem(TUTORIAL_KEY) === '1';
      } catch {
        seen = true; // no storage: do not nag on every start
      }
      if (!seen && !document.querySelector('dialog[open]')) openTutorial();
    },
  };
}
