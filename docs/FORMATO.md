# Formato pixproj (versión 1)

Fuente de verdad del formato de proyecto de PixelForge. El código que lo lee y escribe está en `/core` (`core/src/schema.ts`, `core/src/serialize.ts` y `core/src/node/index.ts`). La app y la skill usan siempre ese código.

## Estructura

Un proyecto pixproj es una **carpeta**:

```text
MiSprite/
├── project.json
└── frames/
    ├── frame000_layerl1.png
    ├── frame000_layerl2.png
    └── frame001_layerl1.png
```

- `project.json`: datos del proyecto, en UTF-8.
- `frames/`: un PNG por celda (frame + capa). Las celdas vacías (todo transparente) no tienen PNG ni aparecen en `project.json`: al guardar se omiten.

## project.json

```json
{
  "version": 2,
  "name": "Caballero",
  "width": 32,
  "height": 32,
  "fps": 12,
  "palette": ["#1A1C2CFF", "#5D275DFF", "#00000000"],
  "layers": [
    { "id": "l1", "name": "Cuerpo", "visible": true, "opacity": 1, "locked": false, "blendMode": "normal" },
    { "id": "l2", "name": "Espada", "visible": true, "opacity": 0.8, "locked": false, "blendMode": "multiply" }
  ],
  "frames": [
    {
      "id": 0,
      "duration": 100,
      "cels": { "l1": "frames/frame000_layerl1.png", "l2": "frames/frame000_layerl2.png" }
    },
    { "id": 1, "duration": 150, "cels": { "l1": "frames/frame001_layerl1.png" } }
  ],
  "tags": [{ "name": "caminar", "from": 0, "to": 1, "direction": "pingpong" }],
  "metadata": { "author": "Kevin" }
}
```

### Campos

| Campo | Tipo | Reglas |
|---|---|---|
| `version` | número | Versión del formato. Hoy es `2`. Se aceptan `1` y `2`; los de la versión 1 se migran al abrir (ver Cambios de versión). |
| `name` | texto | No vacío. |
| `width`, `height` | entero | Tamaño del lienzo en píxeles, de 1 a 512. |
| `fps` | número | Velocidad por defecto de la animación. Mayor que 0. |
| `palette` | lista de texto | Colores `#RRGGBBAA` (hexadecimal, con alfa). Puede estar vacía. |
| `layers` | lista | Al menos una. El orden es de abajo hacia arriba: la primera capa se dibuja al fondo. |
| `frames` | lista | Al menos uno. El orden de la lista es el orden de reproducción. |
| `tags` | lista | Rangos de frames con nombre. Puede estar vacía. |
| `metadata` | objeto | Libre. Lo que no entienda el editor se conserva tal cual. |

### Capa (`layers[]`)

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | texto | Forma `l` + número (`l1`, `l2`…). Único. Estable: no cambia al reordenar ni al renombrar. |
| `name` | texto | Nombre visible para la persona. |
| `visible` | booleano | |
| `opacity` | número | De 0 a 1. |
| `locked` | booleano | |
| `blendMode` | texto | Desde la versión 2. Cómo se mezcla con las capas de abajo: `normal`, `multiply` (multiplicar), `screen` (pantalla), `overlay` (superponer), `lighten` (aclarar), `darken` (oscurecer), `add` (suma) o `difference` (diferencia). Fórmulas de W3C Compositing and Blending, sobre alfa no premultiplicado; donde abajo es transparente, el color de la capa queda igual. |

### Frame (`frames[]`)

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | entero | 0 o mayor. Único. Da el `NNN` del nombre de los PNG. No tiene por qué coincidir con la posición en la lista. |
| `duration` | número | Milisegundos. Mayor que 0. |
| `cels` | objeto | `idDeCapa -> ruta del PNG`. Cada capa debe existir en `layers`. Si una capa no aparece, su celda está vacía (transparente). |

La ruta de cada celda es obligatoriamente `frames/frame{NNN}_layer{idDeCapa}.png`, donde `NNN` es el `id` del frame con al menos 3 dígitos (`frame000`, `frame012`, `frame1000`). Ejemplo: frame 3, capa `l2` → `frames/frame003_layerl2.png`. Cualquier otra ruta se rechaza; así un archivo no puede apuntar fuera de la carpeta.

### Tag (`tags[]`)

| Campo | Tipo | Reglas |
|---|---|---|
| `name` | texto | No vacío. |
| `from`, `to` | entero | **Posiciones** en la lista `frames` (empiezan en 0), ambas incluidas. `from <= to < número de frames`. |
| `direction` | texto | `forward` (de `from` a `to`) o `pingpong` (ida y vuelta). |

## PNG de celdas

- RGBA de 8 bits por canal, sin pérdida. Al leer se acepta cualquier PNG válido (se convierte a RGBA).
- Tamaño exacto del lienzo (`width` x `height`).
- Tamaño máximo por archivo: 8 MiB. `project.json`: 5 MiB como máximo.

## Validación

Todo proyecto se valida antes de guardarse y al cargarse. Los errores indican el campo y el motivo, por ejemplo:

```text
Proyecto inválido:
- palette.0: el color debe tener la forma #RRGGBBAA
- frames/frame001_layerl1.png: falta el archivo
```

Se rechaza: JSON mal formado, campos que faltan o con el tipo incorrecto, colores sin alfa, lienzo fuera de 1..512, ids de capa o frame repetidos, celdas de capas inexistentes, rutas que no siguen el patrón, tags fuera de rango, PNG ausentes, corruptos o de otro tamaño, y versiones del formato más nuevas que la app.

## API de /core

| Función | Entorno | Uso |
|---|---|---|
| `createProject({ name, width, height, fps? })` | todos | Proyecto nuevo con una capa `l1` y un frame. |
| `validateProject(project)` | todos | Lanza `ProjectValidationError` si el proyecto en memoria no es válido. |
| `parseProjectJson(text)` / `validateProjectJson(value)` | todos | Valida el contenido de `project.json`. |
| `projectToFiles(project, codec)` | todos | Proyecto → mapa `ruta -> bytes` (la carpeta en memoria). Valida antes. |
| `projectFromFiles(files, codec)` | todos | Mapa `ruta -> bytes` → proyecto. Valida todo. |
| `projectToZip(project, codec)` / `projectFromZip(bytes, codec)` | todos | Proyecto ↔ `.zip` (ver abajo). |
| `addLayer`, `removeLayer`, `duplicateLayer`, `moveLayer`, `setLayerProps` | todos | Operaciones de capas. Devuelven un `Command` sin aplicar: se llama `redo()` y se guarda en `History`. |
| `addFrame`, `duplicateFrame`, `removeFrame`, `moveFrame`, `setFrameDuration`, `setProjectFps` | todos | Operaciones de frames. Ajustan los tags al insertar o borrar frames. |
| `addTag`, `updateTag`, `removeTag` | todos | Tags con rango validado. |
| `compositeFrame(project, index)` / `isCelEmpty(cel)` | todos | Imagen final de un frame (capas visibles con su opacidad) y detección de celdas vacías. |
| `playSequence(range)` / `nextPosition(pos, len, loop)` | todos | Orden de reproducción (adelante o ping-pong) y avance con o sin bucle. |
| `createPainter`, `withSymmetry`, `mirrorPoints`, `ditherAllows`, `maskedColor`, `PixelPerfect` | todos | Filtros de pintura: simetría, tramas, bloqueo de alfa, solo píxeles existentes y pixel perfect. |
| `selectRect`, `selectMagicWand`, `combineSelections`, `extractSelection`, `flipFloating`, `rotateFloating`, `floatingWrites` | todos | Selecciones (máscara del tamaño del lienzo) y píxeles flotantes para mover, pegar, voltear y rotar. |
| `parseGpl`/`toGpl`, `parseHexPalette`/`toHexPalette`, `PRESET_PALETTES` | todos | Paletas `.gpl` (GIMP, sin alfa) y `.hex` (Lospec, `RRGGBB` o `RRGGBBAA` por línea), y paletas predefinidas. |
| `blendOver(target, source, opacity, mode)`, `BLEND_MODES` | todos | Mezcla de una capa sobre otra con su modo de fusión (lo usa `compositeFrame`). |
| `gradientT`, `gradientUsesSecond`, `ditherThreshold` | todos | Degradado lineal o radial entre dos colores con trama, sin colores nuevos. |
| `shadeColor(color, palette, direction)` | todos | Color vecino más claro u oscuro dentro de la rampa de la paleta (mismo matiz, o grises). |
| `outlineIndices(cel, { outside, diagonal }, mask?)` | todos | Píxeles de un contorno de 1 px por fuera o por dentro, en 4 u 8 direcciones. |
| `selectPolygon(width, height, points)` | todos | Lazo: polígono o trazo a mano alzada, con sus bordes. |
| `transformFloating(f, { angle, scaleX, scaleY, algorithm })`, `scaleNearest`, `scale2x` | todos | Rotar en cualquier ángulo y escalar píxeles flotantes con vecino más cercano o RotSprite (Scale2x x3 y muestreo). |
| `resizeCanvas(project, w, h, anchor)`, `scaleImage(project, factor)` | todos | Cambiar el tamaño del lienzo con ancla de 9 posiciones, y escalar la imagen por un entero (`2` duplica, `-2` reduce a la mitad). Afectan a todas las capas y frames; se aplican con `redo()`. |
| `renderText(text, scale)`, `FONT_CHARACTERS`, `FONT_HEIGHT` | todos | Texto con la fuente pixel del proyecto (ver FUENTE.md) como máscara de píxeles. |
| `brushFromPixels`, `stampCustomBrush`, `withCustomBrush` | todos | Pinceles personalizados a partir de píxeles seleccionados. `PaintOptions.wrap` hace que la pintura cruce los bordes (modo mosaico). |
| `renderFrame`, `exportFramePng(project, frame, { scale, background })` | todos | Un frame como se ve (capas visibles), escalado de x1 a x16, con fondo transparente o de color. |
| `buildSpritesheet(project, frames, options, imageName)`, `layoutSheet` | todos | Spritesheet horizontal, vertical o en cuadrícula con separación, y su JSON en el formato "array" de Aseprite (frames, duraciones, tags, capas). |
| `exportPngSequence`, `sequenceFileNames` | todos | `.zip` con un PNG por frame; los frames de un tag se llaman `tag_00.png`. |
| `encodeGif(frames, { repeat })`, `decodeGif(bytes)` | todos | GIF animado (escritura con gifenc, lectura propia). GIF tiene alfa de 1 bit y duraciones en centésimas de segundo. |
| `sliceSpritesheet(sheet, grid, skipEmpty)`, `gridCells`, `projectFromFrames`, `importAsLayer` | todos | Cortar un spritesheet por tamaño de celda, margen y separación; proyecto nuevo desde imágenes; imagen como capa nueva (con deshacer). |
| `extractPalette`, `setPalette`, `replaceColor`, `colorRamp` | todos | Colores usados en la imagen, cambiar la paleta del proyecto, reemplazar un color en todo el proyecto o una capa, rampas de tonos. |
| `loadProject(dir)` / `saveProject(dir, project)` | Node (`@pixelforge/core/node`) | Leer y escribir la carpeta en disco. `saveProject` no borra archivos ni hace respaldos: eso le corresponde a quien lo llama. |

`codec` es un `PngCodec` (`encode`/`decode`). En Node se usa `nodePngCodec` (pngjs). En el navegador se usa `purePngCodec`, escrito en TypeScript puro: el canvas del navegador premultiplica el alfa y cambiaría los colores semitransparentes.

## Proyecto en .zip

Para navegadores sin acceso a carpetas, y para pasar proyectos entre dispositivos, un pixproj se puede empaquetar en un `.zip` (por convención `Nombre.pixproj.zip`). No es un formato distinto: el `.zip` contiene la misma carpeta.

- Al exportar, `project.json` y `frames/` van en la raíz del `.zip`.
- Al importar se acepta también un `.zip` que contenga una única carpeta con el proyecto dentro (`MiSprite/project.json`), como el que crea "Comprimir carpeta" en Windows.
- Solo se leen `project.json` y los `frames/*.png`; el resto se ignora.
- Límites: 20 000 entradas, 256 MiB descomprimido en total, y los límites por archivo de arriba.

## Cambios de versión

Si el formato cambia: se actualiza este documento, se sube `version` y se agrega una migración automática desde las versiones anteriores. Un proyecto antiguo nunca debe perder datos al abrirse.

| Versión | Cambio | Migración |
|---|---|---|
| 1 | Formato inicial. | |
| 2 | Las capas tienen `blendMode` (2026-12-10, Fase 3b). | Las capas sin `blendMode` quedan en `normal`, que es como se veían. Al guardar se escribe la versión 2. |
