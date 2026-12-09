# PixelForge

Editor de pixel art para PC (PWA) y Android (Capacitor), con una skill de Claude Code que lee y modifica proyectos `.pixproj` para crear y mejorar animaciones.

Estado: **Fase 1** (editor base: un frame y una capa).

## Uso del editor

`npm run dev` y abre la dirección que muestra la terminal.

| Herramienta | Atajo |
|---|---|
| Lápiz | B |
| Borrador | E |
| Balde de relleno (tolerancia, contiguo o global) | G |
| Cuentagotas | I |
| Línea | L |
| Rectángulo (contorno o relleno) | U |
| Elipse (contorno o relleno) | O |
| Mover | V |

- Clic izquierdo pinta con el color primario y clic derecho con el secundario. `X` los intercambia.
- Tamaño del pincel: `[` y `]`, o el control de opciones (1 a 8 px).
- Zoom: rueda del mouse, pellizco, botones o `+` y `-`. `0` ajusta a la pantalla.
- Desplazar: espacio + arrastrar, botón central o dos dedos.
- Deshacer `Ctrl+Z`, rehacer `Ctrl+Y` o `Ctrl+Shift+Z`. Nuevo `Ctrl+N`, abrir `Ctrl+O`, guardar `Ctrl+S`.
- Guardar y abrir: en Chrome y Edge se elige una carpeta pixproj del disco. En otros navegadores se descarga y se importa un `.zip`.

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
