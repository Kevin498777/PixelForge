# PixelForge

Editor de pixel art para PC (PWA) y Android (Capacitor), con una skill de Claude Code que lee y modifica proyectos `.pixproj` para crear y mejorar animaciones.

Estado: **versión 1 completa** (fases 0 a 8). Lo que sigue está en [docs/ROADMAP.md](docs/ROADMAP.md).

![Editor en el escritorio con el proyecto de ejemplo](docs/img/escritorio.png)

<p>
  <img src="docs/img/celular.png" alt="Editor en un celular" width="260">
  <img src="docs/img/celular-panel.png" alt="Panel del celular con Nuevo, Abrir, Guardar y la paleta" width="260">
</p>

## Empezar en 5 minutos

1. **Editor web**: `npm install` y `npm run dev`, y abre la dirección que muestra la terminal. Para la versión final, `npm run build` deja la app en `app/dist`, lista para cualquier hosting estático (o `npm run preview -w app` para probarla). La primera vez aparece un tutorial corto; los atajos y gestos están siempre en el botón **?**.
2. **Como app en la PC o el celular**: abre el editor en Chrome o Edge y elige "Instalar PixelForge" en el menú (en iPhone, "Agregar a inicio" en Safari). Funciona sin conexión.
3. **APK de Android**: `npm run android:debug` y `adb install -r app/android/app/build/outputs/apk/debug/app-debug.apk`, o descárgalo de GitHub Actions. Pasos completos y firma: [docs/ANDROID.md](docs/ANDROID.md).
4. **Skill de Claude Code**: copia `skill/pixelforge` a `~/.claude/skills/` ([docs/INSTALAR-SKILL.md](docs/INSTALAR-SKILL.md)) y pídele a Claude cosas como "mejora la animación de caminar de mi-sprite.pixproj".

## Flujo entre el editor y la skill

```text
 Editor (PC, web o Android)                 Claude Code + skill pixelforge
 --------------------------                 ------------------------------
 Dibujas y animas
 Guardar -> carpeta pixproj o .pixproj.zip -> "revisa y mejora la animación"
                                             - renderiza los frames y los mira
                                             - corrige, agrega intermedios, paleta
                                             - deja un respaldo en .pixforge-backup/
 Abrir el mismo proyecto  <----------------- proyecto modificado (mismo formato)
 Revisas, retocas, exportas PNG/GIF/video
```

En la PC, Guardar en Chrome o Edge escribe directo en una carpeta: la skill trabaja sobre esa misma carpeta y en el editor basta con volver a abrirla. En Android, el proyecto queda en Documentos/PixelForge; para pasarlo a la PC usa Exportar > Proyecto completo (.zip) y Compartir (Drive, correo) o el cable USB. La skill acepta tanto la carpeta como el `.zip`.

## Uso del editor

| Herramienta | Atajo |
|---|---|
| Lápiz | B |
| Borrador | E |
| Balde de relleno (tolerancia, contiguo o global) | G |
| Cuentagotas | I |
| Línea | L |
| Rectángulo (contorno o relleno) | U |
| Elipse (contorno o relleno) | O |
| Mover (o lo seleccionado) | V |
| Selección rectangular | M |
| Lazo (a mano alzada o poligonal) | Q |
| Varita mágica (tolerancia, contiguo o global) | W |
| Degradado (lineal o radial, con trama) | D |
| Aclarar y oscurecer (sobre la paleta) | S |
| Texto (fuente pixel con acentos y ñ) | T |

- Clic izquierdo pinta con el color primario y `Ctrl`+clic con el secundario. `X` los intercambia.
- Tamaño del pincel: `[` y `]`, o el control de opciones (1 a 8 px).
- Zoom: rueda del mouse, pellizco, botones o `+` y `-`. `0` ajusta a la pantalla.
- Mover el lienzo: clic derecho mantenido + arrastrar (sale una mano), espacio + arrastrar, botón central o dos dedos.
- Deshacer `Ctrl+Z`, rehacer `Ctrl+Y` o `Ctrl+Shift+Z`. Nuevo `Ctrl+N`, abrir `Ctrl+O`, guardar `Ctrl+S`.
- Capas (panel derecho): nueva, duplicar, borrar, subir y bajar, arrastrar por el asa para reordenar, ojo (visible), candado (bloqueada), opacidad, modo de fusión (normal, multiplicar, pantalla, superponer, aclarar, oscurecer, suma, diferencia), doble clic en el nombre para renombrar. Solo se pinta en la capa activa, y no si está oculta o bloqueada.
- Línea de tiempo (abajo): una fila por capa y una columna por frame. Clic en una celda elige capa y frame; `Mayús`+clic elige un rango de frames. Botones para nuevo, duplicar, borrar y mover frames, duración por frame (ms) y FPS global.
- Reproducción: `Enter` reproduce o pausa. `,` y `.` van al frame anterior y siguiente. Bucle, ida y vuelta (ping-pong) y tags: elige frames con `Mayús`+clic, crea el tag y elígelo en la lista o en su barra para reproducir solo esa parte.
- Onion skin: frames anteriores en rojo y siguientes en azul, con cantidad y opacidad ajustables. Vista previa flotante a tamaño real y escalada, se mueve arrastrando su barra.
- Todo (capas, frames, tags, propiedades) se puede deshacer.
- Opciones de pintura (panel derecho, según la herramienta): simetría izquierda-derecha, arriba-abajo o ambas con ejes movibles; trama de tablero o Bayer 2x2/4x4 con densidad; pixel perfect para el lápiz de 1 px; bloquear alfa y pintar solo sobre píxeles existentes. Si hay una selección, solo se pinta dentro de ella.
- Selección: arrastra para seleccionar, `Mayús` suma y `Alt` resta. Arrastra dentro de la selección para mover los píxeles; quedan flotando hasta soltarlos con `Esc` o al hacer otra cosa. Copiar `Ctrl+C`, cortar `Ctrl+X`, pegar `Ctrl+V` (también en otro frame o capa), borrar `Supr`, seleccionar todo `Ctrl+A`, quitar la selección `Ctrl+D` o `Esc`. Botones para voltear horizontal y vertical, rotar 90° y transformar (rotar en cualquier ángulo y escalar, con vista previa y algoritmo RotSprite o vecino más cercano); sin selección afectan a toda la capa. En el lazo poligonal se hace clic en cada esquina y otra vez en la primera para cerrar.
- Degradado: arrastra del color primario al secundario (con `Ctrl`, al revés). Con trama mezcla los dos colores sin crear otros. Aclarar y oscurecer: arrastrar aclara y `Ctrl`+arrastrar oscurece, pasando cada píxel al color vecino de su rampa en la paleta.
- Texto: clic donde empieza, escribe y elige el tamaño (x1 a x4). Queda flotando en el color primario para moverlo; `Esc` lo suelta. La fuente es propia del proyecto (ver `docs/FUENTE.md`).
- Pinceles personalizados: selecciona una forma dibujada (hasta 64x64) y pulsa "Crear pincel con la selección". Se guarda en el navegador y se elige en "Pincel" para el lápiz, el borrador y la línea; pinta con el color actual.
- Vista (panel derecho): modo mosaico, que muestra el lienzo 3x3 y deja pintar a través de los bordes para texturas continuas; e imagen de referencia, debajo o encima del dibujo con opacidad. La referencia no se guarda ni se exporta.
- Exportar (`Ctrl+E`, botón de flecha hacia arriba): PNG del frame actual; spritesheet PNG en horizontal, vertical o cuadrícula de N columnas, con separación entre frames y un `.json` de metadatos en el formato de Aseprite (frames, duraciones, tags y capas), que leen Phaser, Godot, Unity y otros; GIF animado con duración por frame y bucle; o secuencia de PNG en un `.zip`, con los frames de un tag nombrados `tag_00.png`. Escala de x1 a x16, fondo transparente o de color, toda la animación o un solo tag (en su dirección), con vista previa. Recuerda los últimos ajustes. El GIF no admite semitransparencia: lo que tiene alfa de 127 o menos queda transparente y el resto opaco.
- Importar (`Ctrl+I`, botón de flecha hacia abajo): un PNG como proyecto nuevo, como capa nueva en el frame actual (si es más grande que el lienzo se recorta desde arriba a la izquierda) o como spritesheet, dividido por tamaño de celda con margen y separación y vista previa de la cuadrícula; un GIF animado, un frame por imagen con su duración; o un proyecto pixproj en `.zip`.
- Exportar video (botón de cámara): WebM de toda la animación o de un tag (con su dirección), con escala, repeticiones y fondo. Respeta la duración de cada frame. Se graba en tiempo real, así que la pestaña debe quedar visible; funciona en Chrome, Edge y Firefox.
- Imagen (botón junto a Guardar): cambiar el tamaño del lienzo con ancla de 9 posiciones, escalar la imagen (x2, x3, x4, 1/2, 1/3, 1/4) y agregar un contorno de 1 px con el color primario, por fuera o por dentro y en 4 u 8 direcciones. Afecta a todas las capas y frames (el contorno, solo a la capa activa) y se puede deshacer.
- Paleta: el proyecto guarda su paleta (los proyectos nuevos empiezan con PICO-8). Carga PICO-8, Sweetie 16, Endesga 32, ARNE 16 o tus paletas guardadas en el navegador; agrega el color primario, quita, reordena arrastrando, extrae los colores de la imagen, importa y exporta `.gpl` y `.hex`. Reemplazar cambia el color elegido por el primario en la paleta y, si quieres, en todo el dibujo (o solo en la capa activa), en un solo paso de deshacer.
- Rampa: tonos más oscuros y más claros del color primario (1 a 4 por lado, con variación de matiz opcional). Clic en un tono para usarlo; "Agregar a la paleta" los suma.
- Guardar y abrir: en Chrome y Edge se elige una carpeta pixproj del disco. En otros navegadores se descarga y se importa un `.zip`. En Android se guarda en Documentos/PixelForge.
- Ayuda: el botón **?** (o la tecla `?`, o F1) muestra todos los atajos y gestos y vuelve a abrir el tutorial.
- Autoguardado: unos segundos después de cada cambio se guarda una copia del proyecto en el navegador (IndexedDB). Si la página se cierra con cambios sin guardar, al volver ofrece recuperarlos. "Recientes" lista los últimos 10 proyectos abiertos o editados. Es una copia aparte: nunca reemplaza tus archivos.
- Instalar como app: en Chrome, Edge o Android, "Instalar PixelForge" desde el menú del navegador (en iPhone, "Agregar a inicio" en Safari). Funciona sin conexión una vez abierta. Cuando hay una versión nueva aparece "Actualizar".
- Celular y tableta: debajo de 900 px de ancho las herramientas pasan a una barra abajo, el panel lateral se abre con su botón (arriba a la izquierda) y la línea de tiempo se puede ocultar. Un dedo dibuja; dos dedos hacen zoom y mueven; un toque rápido con dos dedos deshace y con tres rehace. Con lápiz óptico, la opción "Presión del lápiz óptico" cambia el tamaño del pincel según la presión.

## App Android

La misma app empaquetada con Capacitor. Guarda proyectos en Documentos/PixelForge, exporta con el menú Compartir y tiene modo de pantalla completa. Cómo compilar el APK, firmarlo e instalarlo (o descargarlo de GitHub Actions): [docs/ANDROID.md](docs/ANDROID.md).

## Skill de Claude Code

La skill `pixelforge` deja que Claude Code revise y mejore animaciones de proyectos pixproj: renderiza los frames para mirarlos, dibuja píxel a píxel, maneja frames, genera intermedios y ajusta la paleta, siempre con respaldo previo. Instalación paso a paso (Windows, macOS y Linux): [docs/INSTALAR-SKILL.md](docs/INSTALAR-SKILL.md). Comandos: [skill/pixelforge/SKILL.md](skill/pixelforge/SKILL.md).

## Pruebas

- 300+ pruebas con Vitest: modelo, formato, dibujo, historial, todas las herramientas del editor manejadas sin navegador, la CLI de la skill y casos límite (lienzos de 1x1 y 512x512, 100 frames, archivos dañados).
- Fuzzing con fast-check: los lectores de PNG, GIF, `.zip`, `project.json`, `.gpl` y `.hex` reciben miles de archivos al azar o modificados y deben dar un resultado válido o un error claro; guardar y abrir, y deshacer todo, deben dejar el proyecto idéntico.
- 30 pruebas en navegador (Playwright) en escritorio y en un celular simulado con pantalla táctil, incluido el modo sin conexión, la memoria y recuperar trabajo.
- 18 pruebas en el emulador de Android con toques reales (`npm run android:e2e`).
- GitHub Actions corre lint, pruebas, fuzzing y Playwright en cada push (`.github/workflows/tests.yml`) y compila el APK (`android.yml`).

## Requisitos

Node.js 22 o superior. Para preparar una computadora nueva, sigue [docs/SETUP.md](docs/SETUP.md). El proyecto debe estar en un disco NTFS y fuera de carpetas sincronizadas (OneDrive, Drive).

## Comandos

```powershell
npm install      # instala dependencias
npm run dev      # app web en modo desarrollo
npm test         # pruebas unitarias, de casos límite y fuzzing (Vitest)
npm run test:coverage  # lo mismo con informe de cobertura (coverage/index.html)
npm run test:e2e # pruebas en navegador, escritorio y celular (Playwright; usa Edge en Windows)
npm run lint     # ESLint + Prettier
npm run build    # comprueba tipos y compila la app
npm run bench    # benchmarks de /core (128x128 con 8 capas, y el máximo: 512x512 con 100 frames)
npm run icons -w app   # vuelve a dibujar los íconos de la app (solo si cambia el dibujo)
npm run android:debug  # APK de depuración (requiere Android Studio; ver docs/ANDROID.md)
npm run android:e2e    # prueba la app en un emulador o teléfono con adb (ver docs/ANDROID.md)
npm run build:skill    # vuelve a empaquetar la CLI de la skill (skill/pixelforge/scripts/pixelforge.mjs)
```

El benchmark en el navegador está en `/bench.html` con `npm run dev`: mide pintar, reproducir y autoguardar con el renderizador real.

## Estructura

- `app/`: editor web (Vite + TypeScript, Canvas 2D).
- `core/`: librería compartida: modelo de datos, formato pixproj, utilidades de píxeles.
- `skill/`: skill de Claude Code. `skill/pixelforge` es la carpeta que se instala; `skill/examples/caminante`, un proyecto de ejemplo.
- `e2e/`: pruebas en navegador (Playwright).
- `bench/`: benchmarks.
- `docs/`: documentación. El formato de proyecto está en [docs/FORMATO.md](docs/FORMATO.md).

Las reglas de trabajo están en [CLAUDE.md](CLAUDE.md).
