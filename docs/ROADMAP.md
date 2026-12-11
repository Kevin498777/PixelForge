# Roadmap de PixelForge

El detalle de cada fase está en `Prompts para Claude Code Editor de Pixel Art + Skill.md`. Una fase a la vez, en este orden.

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Monorepo, formato pixproj, `/core` con validación y round-trip | Hecha |
| 1 | Editor base: lienzo, zoom, herramientas de dibujo, colores, historial, guardar/abrir | Hecha |
| 2 | Capas, frames, timeline, reproducción con tags, onion skin, vista previa | Hecha |
| 3 | Selección y varita, simetría, dithering, pixel perfect, bloqueo de alfa, paletas, reemplazo de color, rampas | Hecha |
| 3b | Herramientas extra (ver abajo) | Hecha |
| 4 | Exportar e importar: PNG, spritesheet + JSON, GIF, secuencias | Hecha |
| 5 | PWA, interfaz táctil, gestos, autoguardado, rendimiento | Hecha |
| 6 | Skill de Claude Code | Hecha |
| 7 | APK de Android con Capacitor | Hecha |
| 8 | Pulido, pruebas end-to-end y documentación | Hecha |

## Fase 3b: herramientas extra

Se divide en dos partes: 3b-1 (herramientas de dibujo, puntos 1 a 6 y 12) y 3b-2 (texto, pinceles, referencia, mosaico y video, puntos 7 a 11).

Pedidas el 2026-12-09 para que el editor tenga un repertorio tan completo como un editor de pixel art profesional para móvil, con diseño propio:

1. Degradado con dithering. Hecho en 3b-1.
2. Aclarar y oscurecer (sombreado sobre la paleta). Hecho en 3b-1.
3. Contorno automático (outline). Hecho en 3b-1.
4. Rotar en cualquier ángulo y escalar la selección. Hecho en 3b-1.
5. Cambiar el tamaño del lienzo y de la imagen. Hecho en 3b-1.
6. Lazo de selección. Hecho en 3b-1.
7. Texto con fuente pixel. Hecho en 3b-2.
8. Pinceles personalizados. Hecho en 3b-2.
9. Imagen de referencia. Hecho en 3b-2.
10. Modo mosaico (tiles). Hecho en 3b-2.
11. Exportar video. Hecho en 3b-2.
12. Modos de fusión de capas (implica un cambio de formato con migración). Hecho en 3b-1.

## Fase 8: qué se probó y qué se corrigió

Bugs encontrados por las pruebas nuevas y corregidos (cada uno con su prueba):

1. Crear un proyecto aceptaba 0 fps, negativos o infinitos; luego no se podía guardar.
2. Duplicar el último frame de un tag dejaba la copia fuera del tag.
3. Balde y varita actuaban al tocar: con un segundo dedo (zoom o deshacer con dos dedos) el relleno quedaba, o se deshacía en lugar del paso anterior. Ahora actúan al soltar.
4. El cuentagotas cambiaba el color aunque el toque terminara en zoom.
5. Skill: `render` fallaba con una traza si la carpeta de salida no existía.
6. Skill: los errores de archivos (no existe, sin permiso, disco lleno) salían como "Error inesperado" con traza.
7. Android: el botón Atrás cerraba la app; ahora cierra diálogo, panel, vista previa o selección y, sin nada abierto, la manda al fondo.
8. Android: al abrir desde Recientes, Guardar preguntaba si reemplazar el archivo de Documentos; ahora lo recuerda.
9. Android: comprobar si un archivo existe dejaba errores en la consola.
10. Sin conexión la app no abría si el servidor manda `Vary: Origin` (lo hacen `vite preview` y muchos hostings): el service worker no encontraba los archivos guardados.
11. En la primera visita la página se recargaba sola al activarse el service worker, interrumpiendo el primer dibujo.
12. Celular y APK: pellizcar (también sobre el lienzo, en el WebView de Android) agrandaba la página entera y los paneles quedaban fuera de la pantalla. La página ya no hace zoom (`user-scalable=no` y `touch-action: pan-x pan-y`); el lienzo conserva su propio zoom. Reportado por Anne.
13. Celular y APK: el lienzo desaparecía al pellizcar. Al levantar un dedo antes que el otro, el que quedaba se medía contra la distancia vieja de los dos dedos: la imagen se encogía al mínimo y salía volando de la pantalla. Ahora el pellizco vuelve a empezar cada vez que se pone o se quita un dedo (`app/src/input/pinch.ts`, con pruebas) y ningún gesto deja la imagen fuera de la vista (`keepImageVisible`). "Ajustar a la pantalla" la recentra. Reportado por Anne.

Rendimiento (`npm run bench`, laptop de desarrollo, Node 22):

| Proyecto 512x512, 100 frames, 2 capas | Tiempo |
|---|---|
| Componer un frame | ~18 ms |
| Trazo de 300 segmentos + deshacer | ~4 ms |
| Balde en todo el lienzo | ~43 ms |
| Autoguardado tras un trazo | ~340 ms |
| Guardar el `.zip` completo | ~7 s |
| Abrir el `.zip` completo | ~4,4 s |
| Exportar GIF de 100 frames | ~2,8 s |

Pintar y reproducir siguen fluidos; abrir, guardar y la primera copia de autoguardado de un proyecto de ese tamaño tardan varios segundos y bloquean la pantalla mientras tanto (ver mejoras).

No probado de forma automática: un teléfono real (sí el emulador), el release firmado (falta la keystore), iPhone y Safari, Firefox, y exportar video (necesita una pestaña visible y graba en tiempo real).

## Mejoras futuras

- Guardar, abrir y autoguardar en un Web Worker para que los proyectos grandes (512x512 con muchos frames) no congelen la pantalla varios segundos.
- Componer frames en la GPU (WebGL) para reproducir proyectos de 512x512 con más margen.
- Pasar a Capacitor 9 cuando el equipo use Node 24.
- Correr Playwright también en Firefox y WebKit.
- Prueba de Android en GitHub Actions con un emulador.
- Abrir un `.pixproj.zip` directamente desde el administrador de archivos de Android ("Abrir con").
- Tutorial interactivo que señale cada parte de la pantalla.
