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
| 8 | Pulido, pruebas end-to-end y documentación | Siguiente |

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

## Mejoras futuras

*(Se completará en la Fase 8.)*

Anotado en la Fase 7:

- Android: el botón Atrás del sistema cierra la app (el autoguardado conserva el trabajo); podría cerrar diálogos y el panel primero.
- Android: Recientes no recuerda el archivo de Documentos/PixelForge de cada proyecto; al reabrir desde Recientes, Guardar vuelve a preguntar si reemplaza el archivo con ese nombre.
- Pasar a Capacitor 9 cuando el equipo use Node 24.
