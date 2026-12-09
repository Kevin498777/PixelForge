# PixelForge

Editor de pixel art para PC (PWA) y Android (Capacitor), con una skill de Claude Code que lee y modifica proyectos `.pixproj` para crear y mejorar animaciones.

Estado: **Fase 0** (base del monorepo y formato de proyecto). Todavía no hay interfaz de edición.

## Requisitos

Node.js 22 o superior. Para preparar una computadora nueva, sigue [docs/SETUP.md](docs/SETUP.md). El proyecto debe estar en un disco NTFS y fuera de carpetas sincronizadas (OneDrive, Drive).

## Comandos

```powershell
npm install      # instala dependencias
npm run dev      # app web en modo desarrollo
npm test         # pruebas (Vitest)
npm run lint     # ESLint + Prettier
npm run build    # comprueba tipos y compila la app
```

## Estructura

- `app/`: editor web (Vite + TypeScript, Canvas 2D).
- `core/`: librería compartida: modelo de datos, formato pixproj, utilidades de píxeles.
- `skill/`: skill de Claude Code (Fase 6).
- `docs/`: documentación. El formato de proyecto está en [docs/FORMATO.md](docs/FORMATO.md).

Las reglas de trabajo están en [CLAUDE.md](CLAUDE.md).
