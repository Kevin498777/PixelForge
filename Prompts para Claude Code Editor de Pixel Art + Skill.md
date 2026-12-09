# Prompts para Claude Code: Editor de Pixel Art + Skill

Cada fase es un prompt independiente. Pegalos en orden, uno por sesión de Claude Code, y no pases a la siguiente hasta verificar que la anterior funciona. Al final de cada fase, pedile que actualice `CLAUDE.md` y haga un commit.

**Stack elegido:** Vite + TypeScript, Canvas 2D sin frameworks pesados, PWA, Capacitor para Android. La skill usa scripts Node + TypeScript que comparten el formato del proyecto.

## Fase 0: Base del proyecto y formato de archivo

```text
Vas a ayudarme a construir "PixelForge", un editor de pixel art para PC y Android, pensado también para que Claude Code pueda leer y modificar los proyectos. Esta fase es SOLO la base: no hagas UI todavía.

Tareas:
1. Crea un monorepo simple con estas carpetas: /app (editor web, Vite + TypeScript, sin frameworks de UI), /core (librería TypeScript compartida: modelo de datos, lectura/escritura del formato, utilidades de píxeles), /skill (reservada para después) y /docs.
2. Configura TypeScript estricto, ESLint, Prettier y Vitest. Agrega scripts npm en la raíz: dev, build, test, lint.
3. Define en /docs/FORMATO.md el formato de proyecto abierto "pixproj". Es una CARPETA con:
   - project.json
   - frames/ con un PNG por cada celda (frame + capa), nombrado frame{NNN}_layer{id}.png, RGBA sin compresión con pérdida.
   El project.json tiene: version (1), name, width, height, fps, palette (array de colores hex #RRGGBBAA), layers (id, name, visible, opacity 0-1, locked), frames (id, duration en ms, cels: mapa layerId -> ruta del PNG), tags (name, from, to, direction: forward/pingpong) y metadata libre.
4. En /core implementa: tipos TypeScript del modelo, validación del project.json (con zod), funciones loadProject(dir) y saveProject(dir, project) para Node, y funciones equivalentes que trabajen con un objeto en memoria para el navegador. Usa la librería pngjs para PNG en Node.
5. Escribe tests de Vitest: crear un proyecto, guardarlo, cargarlo y comprobar que es idéntico (round-trip), y que la validación rechaza archivos corruptos con mensajes claros.
6. Crea un CLAUDE.md en la raíz que explique la arquitectura, el formato y las convenciones, para que futuras sesiones tengan contexto.

Criterios de aceptación: npm test pasa, npm run build funciona, FORMATO.md es claro y completo. Cuando termines, resume lo que hiciste y haz un commit.
```

## Fase 1: Editor base con herramientas de dibujo

```text
Lee CLAUDE.md y /docs/FORMATO.md. Esta fase construye el editor con UN solo frame y UNA sola capa, pero con la arquitectura lista para ampliarla.

Requisitos:
1. Lienzo con Canvas 2D que renderiza píxeles nítidos (image-rendering: pixelated), con zoom (rueda del mouse, pellizco en táctil, botones + y -), desplazamiento (arrastrar con espacio o dos dedos) y rejilla opcional que aparece a partir de cierto zoom. Fondo de tablero de ajedrez para la transparencia.
2. Herramientas: lápiz (tamaño 1-8, con interpolación de líneas para que no queden huecos al mover rápido), borrador, balde de relleno (con tolerancia y modo contiguo/global), cuentagotas, línea, rectángulo (relleno y contorno), elipse y mover. Atajos de teclado para cada una y mostrados en tooltips.
3. Selector de color con paleta rápida, color primario y secundario (clic izquierdo/derecho), entrada hexadecimal y canal alfa.
4. Historial deshacer/rehacer ilimitado por comandos (guarda solo los píxeles cambiados por trazo, no copias completas del lienzo). Ctrl+Z, Ctrl+Y y botones.
5. Diálogo de nuevo proyecto (ancho, alto, de 8x8 a 512x512) y guardar/abrir el proyecto usando el formato pixproj. En navegador, usa File System Access API cuando exista y, si no, importar/exportar como .zip.
6. UI limpia y oscura: barra de herramientas a la izquierda, lienzo al centro, panel de colores a la derecha. Estructura el código en módulos (tools/, history/, render/, ui/) y separa la lógica de la vista.
7. Pruebas unitarias para el algoritmo de línea, el relleno y el historial.

No agregues capas, animación ni exportación todavía. Al terminar, explica cómo probarlo, actualiza CLAUDE.md y haz commit.
```

## Fase 2: Capas, frames, timeline y onion skin

```text
Lee CLAUDE.md. Ahora amplía el editor a múltiples capas y múltiples frames respetando el modelo de /core.

Requisitos:
1. Panel de capas: crear, borrar, duplicar, renombrar, reordenar (arrastrar), visibilidad, bloqueo y opacidad. La capa activa recibe el dibujo. Las capas bloqueadas o invisibles no se pueden pintar.
2. Timeline inferior: lista de frames con miniaturas, agregar, duplicar, borrar y reordenar frames, y duración individual por frame. Cuadrícula tipo hoja de exposición (capas en filas, frames en columnas) donde cada celda se puede seleccionar.
3. Reproducción: play/pausa, FPS global, bucle, modo ping-pong y rangos con nombre (tags) como "caminar" o "ataque" que se pueden reproducir por separado.
4. Onion skin configurable: cantidad de frames anteriores y siguientes, opacidad, y tinte de color (rojo para anteriores, azul para siguientes).
5. Previsualización pequeña en tamaño real (1x) y a escala, flotante y movible.
6. Todas las acciones nuevas deben integrarse con deshacer/rehacer. Las celdas vacías no deben guardar PNG en disco (se omiten en cels).
7. Atajos: coma y punto para cambiar de frame, Enter para reproducir.
8. Actualiza la carga/guardado del proyecto y agrega tests de round-trip con varias capas y frames.

Criterios: puedo animar un sprite de 4 frames con 2 capas, ver el onion skin y reproducirlo en bucle. Actualiza CLAUDE.md y haz commit.
```

## Fase 3: Herramientas avanzadas y paletas

```text
Lee CLAUDE.md. Esta fase agrega las herramientas que hacen cómodo trabajar el pixel art.

Requisitos:
1. Selección rectangular y por varita mágica, con mover, copiar, pegar, cortar, voltear horizontal/vertical y rotar 90 grados. Pegar entre frames y capas.
2. Modo simetría (espejo horizontal, vertical o ambos) con eje configurable, aplicable al lápiz, borrador y formas.
3. Dithering: patrones de tablero y de Bayer como pincel.
4. Modo "pixel perfect" opcional para el lápiz (elimina píxeles en L al dibujar curvas).
5. Bloqueo de alfa y modo "solo pintar sobre píxeles existentes".
6. Gestor de paletas: crear, nombrar, guardar varias, añadir/quitar colores, reordenar, extraer la paleta de la imagen actual, importar/exportar paletas .gpl y .hex (formato de Lospec), y paletas predefinidas (PICO-8, Sweetie 16, Endesga 32, ARNE 16).
7. Reemplazo de color global (cambiar un color de la paleta y que se actualice en todo el proyecto, opcional).
8. Rampas de color: generador simple de tonos claros y oscuros a partir de un color.

Incluye tests para las operaciones de selección y la extracción de paleta. Actualiza CLAUDE.md y haz commit.
```

## Fase 3b: Herramientas extra

```text
Lee CLAUDE.md. Esta fase completa el repertorio de herramientas para que el editor sea tan completo como un editor de pixel art profesional para móvil, con diseño propio.

Requisitos:
1. Degradado: lineal y radial entre el color primario y el secundario, con dithering (Bayer o tablero) para pasar entre colores de la paleta sin crear colores nuevos.
2. Aclarar y oscurecer (sombreado): un pincel que mueve cada píxel al color vecino de su rampa en la paleta, sin salir de ella.
3. Contorno automático (outline): añade un borde de 1 px alrededor de la capa o de la selección, por fuera o por dentro, en 4 u 8 direcciones.
4. Transformaciones de la selección: rotar en cualquier ángulo y escalar, con un algoritmo apto para pixel art (vecino más cercano o RotSprite) y vista previa antes de aplicar.
5. Cambiar el tamaño del lienzo (con ancla de 9 posiciones) y escalar la imagen completa (enteros y vecino más cercano). Este cambio afecta a todas las capas y frames y pasa por el historial.
6. Lazo de selección (a mano alzada y poligonal), combinable con la selección rectangular y la varita (sumar, restar).
7. Texto con fuente pixel: al menos una fuente bitmap incluida en el proyecto (con licencia libre, citada en /docs), tamaño entero y color primario.
8. Pinceles personalizados: crear un pincel a partir de la selección y usarlo con lápiz, borrador y líneas. Guardarlos en la configuración local.
9. Imagen de referencia: cargar una imagen que se muestra sobre o debajo del lienzo con opacidad ajustable y que no forma parte del dibujo ni se exporta.
10. Modo mosaico (tiles): vista que repite el lienzo 3x3 para dibujar texturas continuas, pintando también a través de los bordes.
11. Exportar video (WebM con MediaRecorder o una librería ligera que se justifique), con escala y respetando la duración de los frames y los tags.
12. Modos de fusión de capas: normal, multiplicar, pantalla, superponer, aclarar, oscurecer, suma y diferencia. Se guardan en project.json (cambio de formato: actualiza FORMATO.md, sube version y migra los proyectos antiguos con "normal").

Todo cambio al lienzo pasa por el historial. Tests en /core para degradado, sombreado, contorno, rotación y escalado, cambio de tamaño del lienzo, lazo y modos de fusión. Actualiza CLAUDE.md y haz commit.
```

## Fase 4: Exportación e importación

```text
Lee CLAUDE.md. Implementa exportar e importar, usando /core para la lógica que no dependa del navegador.

Requisitos:
1. Exportar PNG del frame actual, con escala entera (1x a 16x) y opción de fondo transparente o color.
2. Exportar spritesheet PNG: orientación horizontal, vertical o cuadrícula con N columnas, con padding opcional entre frames, y que genere además un JSON de metadatos (formato compatible con Aseprite: frames, tags, tamaño).
3. Exportar GIF animado usando la librería gifenc, respetando duración por frame, bucle y tags (poder exportar solo un tag). Con escala.
4. Exportar secuencia de PNG (un archivo por frame, nombrado por tag).
5. Importar: PNG como nuevo proyecto o como capa, spritesheet dividiendo por tamaño de celda (con vista previa de la cuadrícula), GIF animado a frames, y proyecto pixproj en .zip.
6. Un diálogo de exportación con vista previa y ajustes recordados.
7. Tests que comprueben que un spritesheet exportado e importado devuelve los mismos píxeles.

Actualiza CLAUDE.md y haz commit.
```

## Fase 5: PWA, rendimiento y experiencia táctil

```text
Lee CLAUDE.md. Prepara la app para usarse cómodamente en PC y en el celular.

Requisitos:
1. Convierte la app en PWA instalable (manifest, iconos, service worker con caché para uso sin conexión).
2. Diseño responsivo: en pantallas pequeñas, las barras se vuelven plegables o inferiores, con botones de al menos 44 px. Modo horizontal y vertical.
3. Gestos táctiles: un dedo dibuja, dos dedos hacen zoom y desplazamiento, toque de dos dedos para deshacer y de tres para rehacer. Soporte de lápiz óptico con presión opcional para el tamaño.
4. Evita el zoom y el scroll del navegador sobre el lienzo (touch-action) y el menú contextual con pulsación larga.
5. Autoguardado local en IndexedDB cada pocos segundos y recuperación tras cierre inesperado. Lista de proyectos recientes.
6. Rendimiento: renderiza solo las regiones modificadas, usa OffscreenCanvas o capas cacheadas, y verifica que un proyecto de 128x128 con 8 capas y 24 frames se mantiene fluido. Agrega un script de benchmark simple.
7. Accesibilidad básica: foco visible, etiquetas en los botones, contraste suficiente.

Actualiza CLAUDE.md y haz commit.
```

## Fase 6: La skill de Claude Code

```text
Lee CLAUDE.md y /docs/FORMATO.md. Crea la skill "pixelforge" en /skill, para que Claude Code pueda leer, analizar, mejorar y generar animaciones sobre proyectos pixproj.

Estructura:
- /skill/pixelforge/SKILL.md con frontmatter (name, description clara y con las situaciones donde debe activarse: mejorar animaciones, crear ciclos, ajustar paletas, generar frames, revisar sprites en proyectos pixproj) y las instrucciones de flujo de trabajo.
- /skill/pixelforge/scripts/ con CLI en Node + TypeScript (compilado a JS o ejecutable con tsx) que reutiliza /core. Cada comando imprime resultados legibles y falla con mensajes claros.

Comandos de la CLI:
1. info <proyecto>: resumen (tamaño, capas, frames, tags, paleta, píxeles usados).
2. render <proyecto> --frame N --scale S --out archivo.png y render-sheet para generar una imagen con todos los frames, así Claude puede VER la animación con su visión antes y después de modificar.
3. diff <a> <b>: qué frames y capas cambiaron y cuántos píxeles.
4. frame-add, frame-duplicate, frame-delete, frame-move, set-duration.
5. pixels-set: aplica una lista de operaciones JSON (setPixel, fillRect, line, replaceColor, shift, flip) sobre una celda concreta. Esta es la herramienta principal para que Claude dibuje.
6. tween <proyecto> --from A --to B --frames N: genera frames intermedios simples (desplazamiento por bloques con detección de partes por color o capa).
7. palette: remap a una paleta dada, reducir colores, listar colores poco usados.
8. validate: comprueba que el proyecto cumple el formato.
9. Todo comando que modifica crea primero un respaldo en .pixforge-backup/ y nunca sobrescribe sin él.

En SKILL.md documenta un flujo recomendado: (1) info y render-sheet para entender el sprite, (2) proponer un plan de animación en texto, (3) aplicar cambios con pixels-set o tween por frame, (4) volver a renderizar y revisar visualmente, (5) iterar, (6) validate. Incluye principios de animación para pixel art (squash and stretch, anticipación, arcos, mantener la paleta, no introducir colores nuevos salvo pedido, conservar el tamaño del lienzo) y 2 ejemplos de pedidos con su secuencia de comandos.

Incluye tests y un proyecto de ejemplo en /skill/examples. Explica cómo instalarla copiando la carpeta a ~/.claude/skills/. Actualiza CLAUDE.md y haz commit.
```

## Fase 7: APK de Android con Capacitor

```text
Lee CLAUDE.md. Empaqueta la app web como app Android con Capacitor.

Requisitos:
1. Añade Capacitor al proyecto /app (@capacitor/core, cli, android). Configura appId (por ejemplo com.pixelforge.app), nombre y carpeta web de salida.
2. Reemplaza el guardado del navegador por plugins nativos: @capacitor/filesystem para guardar proyectos en el almacenamiento del dispositivo y @capacitor/share para compartir exportaciones (PNG, GIF, zip). Mantén una capa de abstracción para que la misma lógica funcione en web y en Android.
3. Importar y exportar proyectos pixproj como .zip desde el selector de archivos de Android, para pasarlos fácilmente al otro computador.
4. Iconos adaptativos, pantalla de carga, orientación libre, barra de estado oscura y modo inmersivo.
5. Scripts npm: cap:sync, android:debug (APK de depuración) y android:release.
6. Escribe /docs/ANDROID.md con los pasos EXACTOS para compilar: instalar Android Studio y JDK, variables de entorno, ejecutar los scripts, generar un keystore, firmar el APK de release y instalarlo por USB o adb. Incluye una alternativa con GitHub Actions que compile el APK y lo publique como artefacto, con el workflow completo en .github/workflows/.
7. Lista los problemas comunes (SDK faltante, versión de Gradle, permisos) y su solución.

No puedes firmar ni instalar el APK tú, así que deja todo listo y verificado hasta donde sea posible (por ejemplo, que npx cap sync funcione sin errores). Actualiza CLAUDE.md y haz commit.
```

## Fase 8: Pulido, pruebas y documentación

```text
Lee CLAUDE.md. Última fase: calidad y cierre.

Tareas:
1. Pruebas end-to-end con Playwright de los flujos principales: crear proyecto, dibujar, agregar capa y frame, reproducir, exportar GIF y guardar/abrir.
2. Revisa errores en consola, fugas de memoria al cambiar de proyecto y casos límite (lienzos 1x1 y 512x512, proyectos con 100 frames, archivos corruptos).
3. Agrega una pantalla de atajos de teclado y un breve tutorial inicial descartable.
4. Escribe un README completo: qué es, capturas, instalación, uso del editor, uso de la skill con Claude Code, flujo de trabajo entre el editor y la skill (carpeta sincronizada o repositorio) y cómo compilar el APK.
5. Ejecuta lint, tests y build completos y arregla todo lo que falle.
6. Lista pendientes y mejoras futuras en /docs/ROADMAP.md.

Resume el estado final y haz commit.
```

## Consejos de uso

- Si una fase queda muy larga, pídele a Claude Code que la divida en dos y la haga por partes.
- Antes de cada fase nueva, revisa lo anterior corriendo `npm run dev` y probándolo a mano.
- Para pasar proyectos entre el editor y Claude Code, usa una carpeta sincronizada (Drive, Dropbox) o un repositorio privado de GitHub.
- Si algo no te gusta de la interfaz, pídelo en un prompt corto aparte, no lo mezcles con el de la fase.
