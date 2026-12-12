# CLAUDE.md — Reglas de trabajo para PixelForge

Este archivo vive en la raíz del repositorio. Léelo completo al inicio de CADA sesión y respétalo. Si una instrucción mía (del usuario) contradice estas reglas, avísame y pregúntame antes de seguir.

## 1. Qué es el proyecto

PixelForge es un editor de pixel art para PC (PWA) y Android (APK con Capacitor), más una skill de Claude Code que lee y modifica proyectos del editor para mejorar o crear animaciones.

Estructura:
- `/app`: editor web (Vite + TypeScript, Canvas 2D, sin frameworks de UI).
- `/core`: librería TypeScript compartida (modelo de datos, formato pixproj, utilidades de píxeles). La usan la app y la skill.
- `/skill/pixelforge`: la skill (SKILL.md + scripts CLI).
- `/docs`: documentación (FORMATO.md, ANDROID.md, ROADMAP.md).

## 2. Idioma y comunicación

- Responde y comenta en **español**. Los nombres de código (variables, funciones, archivos) van en **inglés**.
- Sé breve y directo. Al terminar una tarea, resume: qué hiciste, qué archivos tocaste, cómo probarlo y qué queda pendiente.
- Si algo es ambiguo y cambia el resultado de forma importante, pregunta UNA vez antes de construir. Si es un detalle menor, elige lo más simple, dilo en una línea y continúa.
- Nunca digas que algo funciona si no lo ejecutaste. Si no pudiste probarlo, dilo explícitamente.

## 3. Forma de trabajar

1. **Una fase a la vez.** Trabajo por fases (ver los prompts de fase). No adelantes funcionalidades de fases futuras.
2. **Planifica antes de escribir.** Para cambios que toquen más de 3 archivos, primero muestra un plan corto y espera mi visto bueno.
3. **Cambios pequeños y verificables.** Prefiere varios pasos chicos con prueba que un cambio enorme sin verificar.
4. **No refactorices por gusto.** No reescribas código que funciona ni cambies estilos de archivos que no estés tocando.
5. **No agregues dependencias sin avisar.** Antes de instalar una librería nueva, explica por qué y qué alternativa simple existe. Prefiere pocas dependencias, mantenidas y ligeras.
6. **Lee antes de editar.** Revisa el código existente y reutiliza lo que ya hay en `/core` en lugar de duplicar lógica.
7. **Si algo falla, busca la causa.** No ocultes errores con try/catch vacíos ni desactives tests para que pasen.

## 4. Git

- Haz un commit al terminar cada tarea coherente, con mensajes en español, en formato `tipo: descripción` (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`). Ejemplo: `feat: agrega balde de relleno con tolerancia`.
- Trabaja en una rama por fase (`fase-1-editor-base`, etc.) y NO hagas push a `main` sin que yo lo pida.
- Nunca uses `git push --force`, `git reset --hard` ni borres ramas sin preguntarme.
- Nunca subas archivos generados o pesados: `node_modules`, `dist`, `android/app/build`, keystores, `.env`. Excepción aprobada: `skill/pixelforge/scripts/pixelforge.mjs` (la CLI empaquetada que se instala); un test comprueba que está al día.
- Mantén un `.gitignore` correcto desde la Fase 0.

## 5. Calidad de código

- TypeScript en modo estricto. Prohibido `any` salvo justificación en un comentario.
- Separa la lógica de la vista: nada de reglas de dibujo dentro de manejadores de eventos del DOM. La lógica de píxeles va en funciones puras y testeables.
- Funciones cortas, nombres claros, un archivo con una responsabilidad. Comenta el "por qué", no el "qué".
- Todo el código que modifica el lienzo debe pasar por el sistema de historial (deshacer/rehacer). Sin excepciones.
- Rendimiento: no copies el lienzo completo por cada trazo, guarda solo los píxeles cambiados. Evita reasignar memoria en bucles calientes.
- Antes de terminar una tarea ejecuta: `npm run lint`, `npm test` y `npm run build`. Si algo falla, arréglalo antes de hacer commit.

## 6. Pruebas

- Escribe tests con Vitest para toda lógica nueva en `/core` (algoritmos de línea, relleno, selección, historial, formato, exportación).
- Un bug corregido necesita un test que lo reproduzca.
- Los tests de formato deben incluir ida y vuelta (guardar y cargar produce datos idénticos).
- Pruebas de interfaz: `npm run test:e2e` (Playwright, `e2e/`, escritorio y celular táctil; en Windows usa Edge). Un cambio de interfaz necesita su prueba ahí. En Android, `npm run android:e2e` con un emulador.
- Fuzzing y propiedades con fast-check en `core/test/fuzz.test.ts` (`FUZZ_RUNS=1000` para más casos). Todo lector de archivos nuevo entra ahí.

## 7. Formato pixproj (regla crítica)

- La fuente de verdad es `/docs/FORMATO.md`. Si cambias el formato, actualiza ese documento Y sube el campo `version`.
- Un cambio de formato debe ser **retrocompatible**: los proyectos antiguos deben abrirse (con migración automática) y nunca perder datos.
- La app y la skill usan SIEMPRE el mismo código de `/core` para leer y escribir proyectos. No crees lectores o escritores paralelos.
- Todo proyecto debe pasar la validación (`validate`) antes de guardarse. Los PNG de celdas se guardan sin pérdida.
- Nunca borres ni sobrescribas el proyecto de un usuario sin crear antes un respaldo.

## 8. Reglas específicas de la skill

- La skill NUNCA modifica un proyecto sin crear primero un respaldo en `.pixforge-backup/`.
- No introduce colores fuera de la paleta del proyecto ni cambia el tamaño del lienzo, salvo que se pida expresamente.
- Después de cada modificación debe poder renderizar el resultado (`render` / `render-sheet`) para revisarlo visualmente.
- Los comandos imprimen mensajes claros y devuelven código de error distinto de cero cuando fallan.
- `SKILL.md` debe mantenerse actualizado cada vez que se agregue, cambie o elimine un comando.

## 9. Android y APK

- Desde esta sesión no se puede firmar ni instalar el APK. Deja el proyecto listo, verifica lo que se pueda (`npx cap sync`) y documenta los pasos manuales en `/docs/ANDROID.md`.
- Toda funcionalidad que use APIs del navegador (archivos, compartir) debe pasar por una capa de abstracción con implementación web y Android.
- Interfaz táctil: botones de al menos 44 px, sin depender de hover ni de atajos de teclado como única vía.

## 10. Seguridad y privacidad

- Nunca escribas claves, tokens ni contraseñas en el código ni en los commits. Usa variables de entorno y `.env.example`.
- La app funciona sin conexión y no envía datos de proyectos a ningún servidor. No agregues analíticas ni llamadas de red sin consultarlo.
- Valida todo archivo importado (PNG, GIF, zip, JSON) y limita tamaños razonables para evitar bloqueos o archivos corruptos.

## 11. Documentación

- Mantén este archivo, `README.md` y `/docs` actualizados cuando cambie la arquitectura, un comando o el flujo de trabajo.
- Si descubres una convención nueva o una decisión importante, anótala aquí en la sección "Decisiones" para que futuras sesiones la conozcan.

## 12. Definición de "terminado"

Una tarea está terminada solo si:
1. Cumple lo pedido en el prompt de la fase, sin funciones extra.
2. `lint`, `test` y `build` pasan.
3. Está probada (automática o manualmente) y sabes explicar cómo.
4. La documentación afectada está actualizada.
5. Hay un commit con mensaje claro.

## 13. Decisiones

*(Claude: agrega aquí decisiones técnicas importantes con fecha y una línea de motivo.)*

- Stack: Vite + TypeScript + Canvas 2D, sin frameworks de UI.
- Formato de proyecto abierto en carpeta (`project.json` + PNG por celda).
- Skill con scripts Node + TypeScript que reutilizan `/core`.
- 2026-12-08: monorepo con npm workspaces (sin pnpm): menos herramientas que instalar.
- 2026-12-08: ids de capa como texto corto (`l1`, `l2`…): nombres de archivo legibles y estables al reordenar.
- 2026-12-08: `/core` trabaja con RGBA en memoria sin depender de Node ni del navegador; `pngjs` solo en el adaptador Node.
- 2026-12-08: preparación del entorno en `docs/SETUP.md` y `setup/instalar-entorno.ps1`.
- 2026-12-09: el proyecto vive en un disco NTFS (`C:\Proyectos\PixelForge`), fuera de USB FAT32 (no admite los enlaces de npm workspaces) y fuera de OneDrive (sincronizaría `node_modules`).
- 2026-12-09: los paquetes del monorepo exportan su código fuente `.ts` (sin paso de compilación propio); Vite, Vitest y TypeScript lo consumen directamente. `build` de `/core` solo comprueba tipos.
- 2026-12-09: el códec PNG se inyecta (`PngCodec`) para que `/core` no dependa de Node ni del navegador; ESLint prohíbe importar `node:*` o `pngjs` en `/core` fuera de `core/src/node`.
- 2026-12-09: id de frame entero (0, 1, 2…); el `NNN` de los PNG es ese id con 3 dígitos. Los tags usan posiciones en la lista de frames.
- 2026-12-09 (Fase 1): dependencia `fflate` en `/core` para zlib (PNG) y `.zip`. El navegador usa `purePngCodec` (PNG en TypeScript puro) porque el canvas premultiplica el alfa y altera colores semitransparentes; Node sigue con pngjs.
- 2026-12-09 (Fase 1): algoritmos de dibujo e historial viven en `/core` (los reutilizará la skill). Las herramientas de la app solo traducen coordenadas y pintan con `PixelRecorder`, que guarda solo los píxeles tocados y produce un `PixelCommand` por trazo.
- 2026-12-09 (Fase 1): colores en bucles calientes como `PackedColor` (entero 0xRRGGBBAA) para no crear objetos por píxel.
- 2026-12-09 (Fase 1): guardar/abrir pasa por `app/src/platform/storage.ts` (`ProjectStorage`): carpeta pixproj con File System Access API o, si no existe, `.zip`. Al guardar en una carpeta nueva que ya tiene `project.json` se pide confirmación.

- 2026-12-09 (Fase 2): las operaciones de capas, frames y tags viven en `core/src/ops/` y devuelven `Command` sin aplicar; el editor las ejecuta con `editor.run(command)`. Los trazos de píxeles siguen con `editor.commit` (ya aplicados).
- 2026-12-09 (Fase 2): una celda vacía y una ausente son lo mismo. El editor crea la celda al pintar (sin historial) y al guardar se omiten las celdas transparentes. Los comandos que quitan capas o frames guardan los objetos `Cel` que había al quitarlos, para que deshacer/rehacer no pierda lo pintado después ni rompa los `PixelCommand` antiguos.
- 2026-12-09 (Fase 2): los ids nuevos de capa y frame son el mayor existente + 1; nunca se renombran los existentes.
- 2026-12-09 (Fase 2): cambiar el FPS global reescribe la duración de todos los frames (la duración por frame manda al reproducir).

- 2026-12-10 (Fase 3): la pintura pasa por `createPainter` de `/core` (simetría después del pincel, luego trama y máscaras de alfa). Las herramientas solo eligen el destino: el `PixelRecorder` del trazo o el overlay de vista previa, ambos limitados a la selección.
- 2026-12-10 (Fase 3): selección = máscara del tamaño del lienzo. Mover, pegar, voltear y rotar crean píxeles flotantes (`editor.floating`) con un `PixelRecorder` abierto; al soltarlos (Esc, otra herramienta, deshacer, cambiar de frame o capa) levantar + soltar queda como un solo paso de deshacer. El portapapeles vive en memoria de la pestaña.
- 2026-12-10 (Fase 3): la paleta activa se guarda en `project.json` (`palette`); las paletas guardadas por la persona van a `localStorage` (`pixelforge.palettes`). Los proyectos nuevos empiezan con PICO-8. Colores de las predefinidas tomados de Lospec.
- 2026-12-10 (Fase 3): reemplazar color afecta por defecto a todo el proyecto, con opción de limitarlo a la capa activa (decisión de Anne).
- 2026-12-10 (Fase 3): en el servidor de desarrollo `window.pixelforge` expone el editor para las pruebas de punta a punta; no existe en el build.

- 2026-12-10 (Fase 3b): la 3b se divide en 3b-1 (dibujo: degradado, sombreado, contorno, transformar, lienzo, lazo, modos de fusión) y 3b-2 (texto, pinceles, referencia, mosaico, video). Aprobado por Anne.
- 2026-12-10 (Fase 3b-1): formato versión 2, con `blendMode` por capa. `validateProjectJson` acepta 1 y 2 y migra a 2 (capas sin modo = `normal`); `ProjectFile` siempre es la versión actual. En pantalla se compone en un canvas del tamaño de la imagen con `globalCompositeOperation`; `add` usa `lighter`, igual que `/core` en píxeles opacos.
- 2026-12-10 (Fase 3b-1): rotar y escalar usan vecino más cercano; RotSprite = Scale2x tres veces (8x) y muestreo, sin colores nuevos. El diálogo transforma los píxeles flotantes y "Cancelar" los devuelve a su lugar sin dejar paso en el historial.
- 2026-12-10 (Fase 3b-1): las rampas del sombreado son colores de la paleta del mismo matiz (±30°) o grises (saturación < 25 %), ordenados por luminosidad; si la rampa se acaba se usa toda la paleta. Con PICO-8 el rojo va a rosa y a púrpura.
- 2026-12-10 (Fase 3b-1): cambiar el tamaño del lienzo o escalar reemplaza todas las celdas en un comando; al cambiar el tamaño (también al deshacer) el editor descarta la selección, ajusta la simetría y emite `project`.

- 2026-12-10 (Fase 3b-2): la fuente del texto es propia ("PixelForge 5x7", `core/src/font.ts`), para no depender de la licencia de un tercero. Licencia propuesta CC0, pendiente de que Anne confirme la licencia del proyecto (no hay LICENSE). Ver `docs/FUENTE.md`.
- 2026-12-10 (Fase 3b-2): el texto, como pegar, entra como píxeles flotantes en el color primario. Los pinceles personalizados son solo forma (pintan con el color actual) y se guardan en `localStorage` (`pixelforge.brushes`, máximo 24 de hasta 64x64).
- 2026-12-10 (Fase 3b-2): modo mosaico y referencia son solo de vista (`editor.tileMode`, `editor.reference`): no van en project.json ni en las exportaciones. En mosaico, lápiz, borrador, formas y sombreado envuelven en el pintor (`wrap`); las demás herramientas reciben la coordenada del lienzo real.
- 2026-12-10 (Fase 3b-2): video sin dependencias: MediaRecorder con VP8 y `captureStream(60)`. Con `captureStream(0)` + `requestFrame` Chrome perdía frames (archivos vacíos), y VP9 no emitía nada. El primer frame se dibuja antes de `start()` (si no, el evento start no llega). La duración se escribe en el WebM con `export/webmDuration.ts`, porque MediaRecorder no la pone. La espera apunta a tiempos absolutos desde el inicio, así los retrasos no se acumulan (prueba: 817 ms para 800 esperados).

- 2026-12-10 (Fase 4): dependencia `gifenc` 1.0.3 (MIT, sin dependencias) en `/core`, solo para escribir GIF; aprobada por Anne. No trae tipos: están en `core/src/types/gifenc.d.ts` (la app los incluye en su tsconfig). Con 255 colores opacos o menos la paleta es exacta (índice 0 = transparente); con más, `quantize` de gifenc reduce a 255.
- 2026-12-10 (Fase 4): lector GIF propio en `core/src/gif.ts` (LZW, entrelazado, disposal 2 y 3), con límites de 2048 px y 1000 frames, para no sumar otra librería y no depender de `ImageDecoder` (no existe en Safari ni Firefox). Cada frame importado queda compuesto como se ve; duraciones de 0 o 10 ms pasan a 100 ms, como en los navegadores.
- 2026-12-10 (Fase 4): exportar e importar viven en `/core` (`export.ts`, `gif.ts`, `import.ts`) para que la skill los use. El JSON del spritesheet sigue el formato "array" de Aseprite; los tags solo se incluyen si su rango completo se exportó, renumerados desde el primer frame exportado.
- 2026-12-10 (Fase 4): al importar PNG se usa primero el decodificador puro (exacto); el del navegador solo para lo que este no cubre (PNG entrelazados). Importar como capa es un comando con deshacer; como proyecto nuevo o spritesheet pide descartar cambios, igual que Abrir. Los ajustes de exportación se guardan en `localStorage` (`pixelforge.export`).

- 2026-12-10 (Fase 5): service worker propio sin dependencias (`app/sw/sw.js` + plugin en `app/vite.config.ts`), en lugar de vite-plugin-pwa; aprobado por Anne. Precarga todos los archivos del build; la versión es un hash de su contenido. La versión nueva espera hasta que la persona pulsa "Actualizar" (antes se escribe el autoguardado). Solo se registra en el build y sobre http/https (no en Capacitor). `base: './'` para que el build funcione en subcarpetas y en la Fase 7.
- 2026-12-10 (Fase 5): íconos en pixel art dibujados por `app/scripts/make-icons.mjs` (pngjs); los PNG se guardan en el repo.
- 2026-12-10 (Fase 5): autoguardado en IndexedDB (`pixelforge`/`recent`) como `.zip` pixproj, 3 s después del último cambio y al ocultar la página; hasta 10 recientes. La recuperación se ofrece solo si la copia más nueva tiene cambios sin guardar. Guarda también la carpeta de origen (`FileSystemDirectoryHandle`) para que "Guardar" vuelva a ella. `createCachingPngCodec` recomprime solo las celdas que cambiaron: la primera copia de 128x128x8x24 tarda ~0,9 s y las siguientes ~20 ms.
- 2026-12-10 (Fase 5): gestos: toque de 2 dedos = deshacer, 3 = rehacer (menos de 300 ms y 12 px). El segundo dedo cancela el trazo del primero. La presión del lápiz óptico escala el pincel cuadrado de 1 px al tamaño elegido (opción, apagada por defecto).
- 2026-12-10 (Fase 5): rendimiento: las herramientas avisan el área escrita (`editor.touchPixel`) y el renderizador sube solo ese rectángulo; las capas bajo la activa se componen una vez y se reutilizan; al reproducir, cada frame compuesto queda en caché. Benchmark: `npm run bench` (Node) y `app/bench.html` (navegador). Resultados en Chrome: trazo 0,2 ms por muestra, frame de 8 capas 1,1 ms.
- 2026-12-10 (Fase 5): diseño para celular debajo de 900 px: herramientas en fila abajo, panel como cajón, línea de tiempo plegable; en horizontal con poca altura las herramientas vuelven a la izquierda. Contraste de textos medido: el más bajo es 5,25:1 (AA).

- 2026-12-09 (Fase 6): la CLI de la skill está en TypeScript (`skill/pixelforge/scripts/src`) y reutiliza `/core`; Vite la empaqueta con zod y fflate en un solo `pixelforge.mjs` que corre con `node` (20+) sin instalar nada. Usa `purePngCodec`, no pngjs. Sin dependencias nuevas; aprobado por Anne.
- 2026-12-09 (Fase 6): en la CLI los frames se cuentan desde 1; códigos de salida 0 bien, 1 error, 2 uso. Todo comando que modifica pasa por `modifyProject` (`io.ts`): cargar, cambiar, validar, respaldar en `.pixforge-backup/<nombre>-<fecha>/` junto al proyecto y guardar; `--dry-run` no escribe. Al guardar una carpeta se borran los PNG de celdas que ya no existen.
- 2026-12-09 (Fase 6): colores permitidos = paleta del proyecto (o los usados si la paleta está vacía) + transparente; `pixels-set` rechaza el resto salvo `--allow-new-colors`. `tween` empareja partes (píxeles del mismo color que se tocan, o capas enteras) por color, tamaño y centro, y las mueve en línea recta.

- 2026-12-10 (Fase 7): Capacitor 8.6 (no 9: la 9 exige Node 24 y el equipo tiene Node 22), con `@capacitor/filesystem` y `@capacitor/share` para guardar y exportar y `@capacitor/splash-screen`; todos MIT, aprobados por Anne. La barra de estado oscura usa el plugin `SystemBars` que ya trae Capacitor 8 (sin `@capacitor/status-bar`). appId `com.pixelforge.app`; el proyecto Android está en `app/android` y se guarda en git (sin builds ni `assets/public`).
- 2026-12-10 (Fase 7): en Android, `ProjectStorage` modo `device`: Guardar escribe `.pixproj.zip` en Documentos/PixelForge (pregunta antes de reemplazar otro archivo); Abrir usa el selector del sistema (`<input type=file>`). Todo lo exportado pasa por `saveFiles` (`platform/files.ts`): descarga en el navegador, menú Compartir en Android. Nuevo formato de exportación "Proyecto completo (.pixproj.zip)" en ambos. El service worker no se registra en Android.
- 2026-12-10 (Fase 7): modo inmersivo con un plugin propio (`ImmersivePlugin.java`) porque `SystemBars.hide` no vuelve a esconder las barras tras un diálogo; el botón "Pantalla completa" usa la Fullscreen API en el navegador. Íconos adaptativos y splash los dibuja `make-icons.mjs` con el mismo arte. `scripts/android.mjs` busca Java 21 (el de Android Studio si `JAVA_HOME` no es 17-21) y el SDK solos. La firma de release se lee de variables `PIXELFORGE_*` o de `app/android/keystore.properties` (ignorado); nunca hay contraseñas en el repo.
- 2026-12-11: la página nunca hace zoom (meta viewport `user-scalable=no`, `body { touch-action: pan-x pan-y }`): el WebView de Android agrandaba toda la interfaz al pellizcar y los paneles se perdían. El zoom es solo el del lienzo.
- 2026-12-11: el pellizco vive en `app/src/input/pinch.ts` (puro, con pruebas) y se reinicia cada vez que entra o sale un dedo; pan y zoom por gestos pasan por `keepImageVisible` (quedan al menos 48 px de imagen en pantalla). `android:e2e` acepta `ANDROID_SERIAL` cuando hay varios dispositivos.
- 2026-12-11 (diseño de Anne): celular en vertical (`max-width: 900px` y `orientation: portrait`) con diseño propio en `app/src/ui/mobile/`: paleta de 2 filas arriba, fila de fotogramas con color actual, Play y llave (abre la línea de tiempo como hoja bajo esa fila), botones flotantes de mover y lupa, fila de botones redondos, fila de capas y dos filas de herramientas blancas (la activa en verde lima). La barra superior (Nuevo, Abrir, Guardar…) se mueve por JS dentro del panel lateral, antes de la paleta, y "Menú" abre el panel; al girar vuelve a su sitio. Escritorio y horizontal no cambian. El fondo del lienzo sale de `--stage-bg`. En las pruebas, `press()` abre el panel o la línea de tiempo si el botón vive ahí.
- 2026-12-11 (pedido de Anne): excepción a la regla de 44 px solo en el diseño de celular en vertical: muestras de paleta de 26 px, botones de 32-36 px y botones flotantes de 46 px, sin solaparse (lo comprueba `e2e/mobile.spec.ts`), porque el diseño de 44 px tapaba gran parte del lienzo. Dos pestañas en los bordes del lienzo ocultan la paleta y los fotogramas, o las filas de abajo; la elección se guarda en `localStorage` (`pixelforge.mobileHidden`). Las pestañas dibujan 18 px de alto pero su área táctil es mayor (`::before`).
- 2026-12-11 (pedido de Anne): el fondo del lienzo es un color liso (`PAPER`, `#696c70`, en `renderer.ts`) y no un tablero. Los cuadros medían 8 px fijos en pantalla y, al acercar, cada píxel parecía dividido en 5x5. Las miniaturas y la ventana de vista previa conservan el tablero, que ahí sí indica transparencia sin confundir.
- 2026-12-12 (pedido de Anne): el clic derecho mantenido del ratón agarra y mueve el lienzo (cursor `grabbing`), no pinta. El color secundario se pinta con `Ctrl`+clic (también oscurecer e invertir el degradado); el botón lateral de un lápiz óptico sigue pintando con el secundario.

## 14. Mapa del código (actualizado en Fase 8)

Comandos desde la raíz: `npm run dev` (app en Vite), `npm run build`, `npm test` (Vitest), `npm run lint` (ESLint + Prettier), `npm run format`, `npm run cap:sync`, `npm run android:debug`, `npm run android:release`, `npm run android:e2e`, `npm run test:e2e`, `npm run test:coverage`, `npm run bench`.

- `core/src/model.ts`: tipos `Project`, `Layer`, `Frame`, `Cel` (RGBA en `Uint8ClampedArray`), `Tag`.
- `core/src/schema.ts`: esquema zod de `project.json`, `ProjectValidationError` con mensajes `campo: motivo`.
- `core/src/serialize.ts`: `validateProject`, `projectToFiles` / `projectFromFiles` (carpeta en memoria `ruta -> bytes`), interfaz `PngCodec`.
- `core/src/node/index.ts` (`@pixelforge/core/node`): `nodePngCodec` (pngjs), `loadProject(dir)`, `saveProject(dir, project)`.
- `core/src/pixels.ts`, `create.ts`, `paths.ts`: utilidades de píxeles (`Rgba` y `PackedColor`), proyecto nuevo y rutas de PNG.
- `core/src/draw/`: `plotLine` (Bresenham simétrica), `stampBrush`/`withBrush` (1-8 px), `plotRect`, `plotEllipse`, `floodFillIndices` (tolerancia, contiguo/global), `shiftCel`. Todas puras: emiten puntos o devuelven índices, no pintan.
- `core/src/history/`: `History` (deshacer/rehacer ilimitado), `PixelRecorder` y `PixelCommand`.
- `core/src/png.ts`: `encodePng`/`decodePng`/`purePngCodec`. `core/src/zip.ts`: `projectToZip`/`projectFromZip` con límites de tamaño.
- `core/src/ops/`: `layers.ts`, `frames.ts`, `tags.ts` (operaciones con deshacer) y `command.ts` (`makeCommand`).
- `core/src/compose.ts`: `compositeFrame`, `blendOver`, `isCelEmpty`. `core/src/playback.ts`: `playSequence`, `nextPosition`.
- `core/src/draw/paint.ts`: simetría, tramas, máscaras de alfa, `createPainter` y `PixelPerfect`.
- `core/src/selection.ts`: selecciones, varita, píxeles flotantes, voltear y rotar.
- `core/src/palette.ts`: paletas predefinidas, `.gpl`/`.hex`, extraer, `setPalette`, `replaceColor`, `colorRamp`.
- `core/src/draw/gradient.ts`, `shade.ts`, `outline.ts`: degradado con trama, sombreado sobre la paleta, contorno.
- `core/src/font.ts`: fuente pixel y `renderText`. `core/src/draw/brush.ts`: pincel cuadrado y personalizados.
- `core/src/transform.ts`: `scaleNearest`, `scale2x`, `transformFloating` (rotar y escalar). `core/src/ops/canvas.ts`: `resizeCanvas`, `scaleImage`.
- `core/src/export.ts`: `renderFrame`, `exportFramePng`, `layoutSheet`, `buildSpritesheet` (imagen + JSON de Aseprite), `sequenceFileNames`, `exportPngSequence`. `core/src/gif.ts`: `encodeGif` (gifenc) y `decodeGif` (propio). `core/src/import.ts`: `gridCells`, `cropCel`, `sliceSpritesheet`, `projectFromFrames`, `importAsLayer`.
- `core/test/`: round-trip (incluye varias capas y frames), validación, dibujo, historial, operaciones, composición y reproducción, PNG y zip; `edge-cases.test.ts` (tamaños y archivos extremos) y `fuzz.test.ts` (fast-check).
- `app/test/tools.test.ts`: todas las herramientas manejadas a través del `Editor`, sin DOM.
- `e2e/`: Playwright (`helpers.ts` con toques, gestos y vigilancia de errores; `editor.spec.ts`). `playwright.config.ts` en la raíz. `.github/workflows/tests.yml` corre lint, pruebas y Playwright.
- `app/src/editor.ts`: estado del editor (proyecto, frame y capa activos, `editableCel()`, `run`/`commit`, onion skin, colores, herramienta, opciones, viewport) con eventos `subscribe/emit`. Sin DOM.
- `app/src/viewport.ts`: zoom y conversión pantalla→píxel (puro, con tests en `app/test/`).
- `app/src/tools/`: una herramienta por archivo, interfaz `Tool` (`begin/move/end/cancel` con coordenadas de píxel y modificadores). `tool.ts` da los destinos de pintura (`recorderTarget`, `overlayTarget`); `selection.ts` tiene la selección rectangular, el lazo, la varita y el arrastre de lo seleccionado; `gradient.ts`, `shade.ts` y `text.ts`, el degradado, el sombreado y el texto.
- `app/src/selectionActions.ts`: copiar, cortar, pegar, borrar, voltear y rotar.
- `app/src/render/renderer.ts`: dibuja el fondo liso, onion skin, capas visibles con su opacidad, vista previa de herramientas y rejilla (desde zoom 8x), una vez por frame de animación. `thumbnail.ts`: miniaturas de la línea de tiempo.
- `app/src/playback/player.ts`: reproducción (respeta la duración de cada frame, bucle, ping-pong, tags).
- `app/src/input/`: puntero (dibujo, pan con espacio/botón central/dos dedos, pellizco, rueda), atajos de teclado y `backButton.ts` (qué cierra el botón Atrás de Android). `app/src/ui/helpDialog.ts`: atajos y gestos (tabla de herramientas generada de `TOOLS`) y tutorial de la primera visita.
- `app/src/ui/mobile/`: diseño de celular en vertical (`mobileLayout.ts` lo arma; `paletteStrip.ts`, `frameStrip.ts`, `layerStrip.ts`, `canvasButtons.ts`, `mobile.css`). Pruebas en `e2e/mobile.spec.ts`.
- `app/src/ui/`: barra superior, herramientas, panel de color, opciones, diálogo de nuevo proyecto, `layersPanel.ts`, `timeline.ts` (hoja de exposición, tags, controles), `previewWindow.ts`, `palettePanel.ts` (paletas y rampas), `transformDialog.ts` (rotar y escalar), `imageDialog.ts` (lienzo, escalar, contorno), `textDialog.ts`, `videoDialog.ts`, `exportDialog.ts` (PNG, spritesheet, GIF y secuencia con vista previa), `importDialog.ts` (PNG, spritesheet con cuadrícula, GIF y .zip), `viewPanel.ts` (mosaico y referencia) y `dragReorder.ts` (reordenar arrastrando con puntero o dedo, en lista o cuadrícula).
- `app/src/platform/files.ts` (elegir y descargar archivos), `paletteStore.ts` y `brushStore.ts` (paletas y pinceles guardados en el navegador).
- `app/src/export/video.ts` (grabar WebM) y `webmDuration.ts` (escribir la duración en el WebM).
- `app/src/platform/storage.ts`: capa de guardado/apertura: carpeta (Chrome, Edge), `.zip` (otros navegadores) o Documentos/PixelForge (Android). `native.ts`: todo lo de Capacitor (detectar Android, compartir, Documentos, inmersivo, splash); `files.ts`: `pickFile`, `saveFiles`/`download`.
- `app/src/platform/autosave.ts` (autoguardado, recuperación y recientes en IndexedDB), `pwa.ts` (registro del service worker y aviso de actualización). `app/src/ui/recentDialog.ts`: diálogo Recientes y pregunta de recuperación.
- `app/sw/sw.js` (service worker; el build le pone la lista de archivos), `app/vite.config.ts` (lo genera), `app/public/` (manifest e íconos), `app/scripts/make-icons.mjs` (íconos web y de Android).
- `app/capacitor.config.json`, `app/android/` (proyecto Android; código propio en `app/src/main/java/com/pixelforge/app/`: `MainActivity`, `ImmersivePlugin`, `BackButtonPlugin`), `app/scripts/android.mjs` (sync y compilación), `app/scripts/android-e2e.mjs` (prueba en emulador con toques reales vía DevTools y adb), `.github/workflows/android.yml` (APK en GitHub Actions). Pasos en `docs/ANDROID.md`.
- `bench/`: proyecto de benchmark y medición de `/core` (`npm run bench`), incluido el máximo de 512x512 con 100 frames (`large.bench.ts`); `app/bench.html` + `app/src/bench.ts`: benchmark en el navegador (solo en desarrollo).
- `skill/pixelforge/`: la skill que se instala. `SKILL.md` (instrucciones y comandos) y `scripts/pixelforge.mjs` (generado con `npm run build:skill` desde `scripts/src`: `cli.ts` comandos y argumentos, `io.ts` cargar/guardar/respaldar, `colors.ts`, `pixels.ts` operaciones de `pixels-set`, `render.ts` render y hoja, `tween.ts`). `skill/vite.config.ts` y `skill/tsconfig.json` para empaquetar y comprobar tipos.
- `skill/examples/`: `make-example.mjs` dibuja `caminante` (16x16, 4 frames, PICO-8). `skill/test/`: pruebas de la CLI y de que el empaquetado está al día.
- Instalación de la skill: `docs/INSTALAR-SKILL.md`.
- Formato completo en `docs/FORMATO.md`.
