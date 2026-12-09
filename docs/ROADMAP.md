# Roadmap de PixelForge

El detalle de cada fase está en `Prompts para Claude Code Editor de Pixel Art + Skill.md`. Una fase a la vez, en este orden.

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Monorepo, formato pixproj, `/core` con validación y round-trip | Hecha |
| 1 | Editor base: lienzo, zoom, herramientas de dibujo, colores, historial, guardar/abrir | Hecha |
| 2 | Capas, frames, timeline, reproducción con tags, onion skin, vista previa | Siguiente |
| 3 | Selección y varita, simetría, dithering, pixel perfect, bloqueo de alfa, paletas, reemplazo de color, rampas | Pendiente |
| 3b | Herramientas extra (ver abajo) | Pendiente |
| 4 | Exportar e importar: PNG, spritesheet + JSON, GIF, secuencias | Pendiente |
| 5 | PWA, interfaz táctil, gestos, autoguardado, rendimiento | Pendiente |
| 6 | Skill de Claude Code | Pendiente |
| 7 | APK de Android con Capacitor | Pendiente |
| 8 | Pulido, pruebas end-to-end y documentación | Pendiente |

## Fase 3b: herramientas extra

Pedidas el 2026-12-09 para que el editor tenga un repertorio tan completo como un editor de pixel art profesional para móvil, con diseño propio:

1. Degradado con dithering.
2. Aclarar y oscurecer (sombreado sobre la paleta).
3. Contorno automático (outline).
4. Rotar en cualquier ángulo y escalar la selección.
5. Cambiar el tamaño del lienzo y de la imagen.
6. Lazo de selección.
7. Texto con fuente pixel.
8. Pinceles personalizados.
9. Imagen de referencia.
10. Modo mosaico (tiles).
11. Exportar video.
12. Modos de fusión de capas (implica un cambio de formato con migración).

## Mejoras futuras

*(Se completará en la Fase 8.)*
