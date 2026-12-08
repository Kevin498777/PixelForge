# Crear el proyecto "PixelForge" en Claude (claude.ai)

Un proyecto de Claude guarda instrucciones y archivos. Así, cada conversación dentro de él ya conoce PixelForge sin que tengas que explicarlo de nuevo. Úsalo para **planear, resolver dudas y revisar**. El código lo escribe **Claude Code** en tu laptop, y Claude Code lee `CLAUDE.md` por su cuenta.

## Pasos

1. Entra a claude.ai, abre **Projects** y pulsa **Create project**.
2. Rellena los campos con los textos de abajo.
3. En **Project knowledge**, sube los archivos de la lista.
4. Cuando avances de fase, vuelve a subir `CLAUDE.md` (y `docs/FORMATO.md` cuando exista) para que el proyecto tenga la versión al día.

## Nombre

```
PixelForge
```

## Descripción

```
Editor de pixel art para PC (PWA) y Android (Capacitor), con una skill de Claude Code que lee y modifica proyectos .pixproj para crear y mejorar animaciones.
```

## Instrucciones del proyecto (Custom instructions)

Copia el bloque completo:

```
Contexto: estoy construyendo PixelForge, un editor de pixel art para PC (PWA) y Android (APK con Capacitor), más una skill de Claude Code que lee y modifica proyectos del editor. El código lo escribe Claude Code en mi laptop; aquí lo uso para planear, resolver dudas, revisar código y preparar prompts.

Stack y arquitectura:
- Vite + TypeScript estricto + Canvas 2D, sin frameworks de UI. Monorepo con npm workspaces.
- /app: editor web. /core: librería compartida (modelo de datos, formato pixproj, utilidades de píxeles). /skill/pixelforge: skill (SKILL.md + CLI en Node/TS que reutiliza /core). /docs: FORMATO.md, ANDROID.md, ROADMAP.md, SETUP.md.
- Formato "pixproj": una carpeta con project.json (version, name, width, height, fps, palette #RRGGBBAA, layers, frames con cels layerId -> PNG, tags, metadata) y frames/frame{NNN}_layer{id}.png sin pérdida. Validación con zod; PNG con pngjs en Node.
- Pruebas con Vitest (Playwright en la Fase 8). Historial deshacer/rehacer guardando solo los píxeles cambiados.

Trabajo por fases (una por sesión): 0 base y formato, 1 editor base, 2 capas/frames/timeline/onion skin, 3 herramientas avanzadas y paletas, 4 exportar/importar (PNG, spritesheet, GIF con gifenc), 5 PWA/táctil/rendimiento, 6 skill de Claude Code, 7 APK Android con Capacitor, 8 pulido, e2e y documentación.

Reglas que debes respetar en tus respuestas:
- Responde en español; los nombres de código, en inglés.
- Sé breve y directo. Si algo es ambiguo e importante, pregunta una vez; si es un detalle menor, elige lo más simple y dilo.
- No adelantes funcionalidades de fases futuras ni propongas dependencias nuevas sin justificar por qué y qué alternativa simple existe.
- El formato pixproj debe seguir siendo retrocompatible: si cambia, se actualiza FORMATO.md y se sube la versión.
- La lógica de píxeles va en funciones puras y testeables, separada de la vista. Todo cambio al lienzo pasa por el historial.
- La app funciona sin conexión y no envía datos a servidores.
- La skill siempre crea un respaldo en .pixforge-backup/ antes de modificar, no introduce colores fuera de la paleta y no cambia el tamaño del lienzo salvo que se pida.
- Commits en español con el formato "tipo: descripción" y una rama por fase.
- Cuando me des un prompt para Claude Code, entrégalo en un bloque de código listo para pegar.
```

## Archivos para "Project knowledge"

Sube estos archivos desde la carpeta del repositorio:

| Archivo | Para qué |
|---|---|
| `CLAUDE.md` | Reglas de trabajo y decisiones técnicas |
| `Prompts para Claude Code Editor de Pixel Art + Skill.md` | Plan completo de las 9 fases |
| `docs/SETUP.md` | Entorno y decisiones iniciales |
| `docs/FORMATO.md` | Formato pixproj (súbelo cuando exista, después de la Fase 0) |

## Estado actual

- Repositorio git iniciado en `main` con `.gitignore`, `CLAUDE.md`, prompts, script de instalación y estos documentos.
- **Siguiente paso:** preparar la laptop nueva (`docs/SETUP.md`) y empezar la **Fase 0** en la rama `fase-0-base`.
