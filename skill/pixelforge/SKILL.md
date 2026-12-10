---
name: pixelforge
description: Lee, revisa, mejora y genera animaciones de pixel art en proyectos pixproj de PixelForge (carpetas con project.json y frames/*.png, o .zip). Úsala cuando pidan mejorar o corregir una animación, crear un ciclo (caminar, correr, respirar, saltar, idle), agregar o generar frames intermedios, ajustar o reducir la paleta, cambiar duraciones, revisar sprites o comparar dos versiones de un proyecto pixproj o PixelForge.
---

# PixelForge: trabajar con animaciones pixproj

Esta skill trae una CLI que lee y modifica proyectos pixproj sin abrir el editor. Con ella puedes ver la
animación (renderizándola a PNG y mirando la imagen), dibujar píxel a píxel, manejar frames y paletas, y
comprobar que el proyecto sigue siendo válido.

## La CLI

Está en `scripts/pixelforge.mjs`, dentro de la carpeta de esta skill (normalmente
`~/.claude/skills/pixelforge/scripts/pixelforge.mjs`). Solo necesita Node.js 20 o superior, sin instalar nada.

```bash
PF="$HOME/.claude/skills/pixelforge/scripts/pixelforge.mjs"   # ajusta la ruta si la skill está en otro lugar
node "$PF" help
```

En PowerShell: `$PF = "$HOME\.claude\skills\pixelforge\scripts\pixelforge.mjs"` y luego `node $PF help`.

- `<proyecto>` es la carpeta pixproj (la que tiene `project.json`), el propio `project.json` o un `.zip`.
- Los frames se cuentan desde 1, como en el editor. Las capas se nombran por id (`l1`, `l2`) o por nombre.
- Los colores se escriben `#rrggbb`, `#rrggbbaa` o `transparent`.
- Código de salida: 0 bien, 1 error (proyecto inválido, archivo que falta), 2 uso incorrecto. Los mensajes
  dicen qué falló y cómo corregirlo: léelos antes de reintentar.

## Reglas (no negociables)

1. Todo comando que modifica crea antes un respaldo en `.pixforge-backup/<nombre>-<fecha>/`, junto al proyecto,
   y no toca nada si el respaldo falla. No modifiques los archivos del proyecto por otros medios: usa la CLI.
2. No introduzcas colores fuera de la paleta del proyecto. `pixels-set` los rechaza; usa `--allow-new-colors`
   solo si la persona lo pidió expresamente.
3. No cambies el tamaño del lienzo salvo pedido expreso (la CLI no lo hace).
4. Después de cada cambio, vuelve a renderizar y mira la imagen antes de seguir.
5. Antes de un cambio grande o dudoso, prueba con `--dry-run`.

## Flujo recomendado

1. **Entender el sprite.** `info <proyecto>` (tamaño, capas, frames, tags, paleta y colores usados) y
   `render-sheet <proyecto> --out hoja.png`. Abre `hoja.png` y míralo: cada celda trae su número, duración y tags.
   Para detalle, `render --frame N --scale 8 --out f.png`, o `--layer` para ver una sola capa.
2. **Proponer un plan en texto** antes de tocar nada: qué frames cambian, qué partes se mueven y cuántos
   píxeles, qué colores de la paleta se usan, y qué principio de animación se aplica. Si el pedido es ambiguo,
   pregunta.
3. **Aplicar los cambios** frame por frame con `pixels-set` (la herramienta principal para dibujar), o `tween`
   para generar intermedios y luego retocarlos con `pixels-set`. Usa `frame-duplicate` para partir de una pose
   existente en lugar de dibujar desde cero.
4. **Volver a renderizar y revisar** con `render-sheet` (y `render` del frame tocado a escala grande). Compara
   con el respaldo usando `diff <respaldo> <proyecto>` para confirmar que solo cambió lo previsto.
5. **Iterar** hasta que la animación se vea bien. Cuenta qué cambiaste y por qué.
6. **Validar** al final con `validate <proyecto>` y dile a la persona dónde quedó el respaldo.

## Principios de animación para pixel art

- **Squash and stretch:** aplasta el personaje 1 px al aterrizar o al apoyarse y estíralo 1 px en el aire. En
  sprites pequeños, un píxel ya se nota; no deformes de más.
- **Anticipación:** antes de una acción (salto, golpe) agrega un frame que vaya en sentido contrario (agacharse
  antes de saltar).
- **Arcos:** las partes que se mueven (brazos, cabeza al caminar, objetos lanzados) siguen curvas, no líneas
  rectas. El `tween` mueve en línea recta: corrige el frame del medio.
- **Rebote al caminar:** el cuerpo sube 1 px en el paso (piernas juntas) y baja en el contacto (piernas abiertas).
- **Timing con la duración:** en vez de agregar frames, cambia la duración (`set-duration`): poses clave más
  largas, intermedios más cortos. 80 a 150 ms por frame es lo habitual.
- **Ciclos:** el último frame debe enlazar con el primero; revisa la hoja como si se repitiera.
- **Silueta y legibilidad:** la pose se tiene que entender solo por la silueta. Evita píxeles sueltos y
  "escalones" dobles en las líneas (pixel perfect).
- **Mantén la paleta** y la cantidad de colores; los nuevos tonos salen de la paleta (rampas), no inventados.
- **Conserva el tamaño del lienzo** y la posición de referencia (los pies en la misma línea de base en todos
  los frames, salvo saltos).

## Comandos

### Ver y revisar

| Comando | Qué hace |
|---|---|
| `info <p> [--json]` | Resumen: lienzo, fps, capas (id, nombre, visibilidad, opacidad, modo de fusión, píxeles), frames con duración y capas con dibujo, tags, paleta y colores usados (marca los que están fuera de la paleta). |
| `render <p> --out f.png [--frame N] [--scale S] [--layer ID] [--transparent]` | Un frame como se ve (o una sola capa). Por defecto sobre tablero, para ver lo transparente. Escala automática si no se indica. |
| `render-sheet <p> --out f.png [--scale S] [--columns C]` | Todos los frames en una hoja con número, duración y tags. |
| `diff <a> <b> [--json]` | Diferencias entre dos proyectos (por ejemplo, el respaldo y el actual): tamaño, frames, capas, tags, paleta, duraciones y píxeles distintos por frame y capa. |
| `validate <p>` | Comprueba el formato pixproj. Avisa si hay colores fuera de la paleta. |

### Frames

| Comando | Qué hace |
|---|---|
| `frame-add <p> [--at N]` | Frame vacío en la posición N (por defecto, al final). |
| `frame-duplicate <p> --frame N` | Copia el frame N justo después. |
| `frame-delete <p> --frame N` | Borra el frame N (queda al menos uno). |
| `frame-move <p> --frame N --to M` | Mueve el frame. Los tags conservan sus posiciones. |
| `set-duration <p> (--frame N \| --all) --ms D` | Duración en milisegundos. |

Agregar o borrar frames ajusta los tags que los contienen.

### Dibujar: `pixels-set`

```bash
node "$PF" pixels-set <p> --frame N --layer ID --ops cambios.json
node "$PF" pixels-set <p> --frame N --layer ID --json-ops '[{"op":"setPixel","x":3,"y":4,"color":"#ff004d"}]'
```

Las operaciones se aplican en orden sobre la celda (frame N, capa ID). Coordenadas desde (0, 0) arriba a la
izquierda; lo que cae fuera del lienzo se ignora.

| Operación | Campos |
|---|---|
| `setPixel` | `x`, `y`, `color` |
| `setPixels` | `points` (lista de `[x, y]`), `color` |
| `fillRect` / `rect` | `x`, `y`, `w`, `h`, `color` (relleno / solo borde) |
| `line` | `x0`, `y0`, `x1`, `y1`, `color` |
| `replaceColor` | `from`, `to` (solo en esa celda) |
| `shift` | `dx`, `dy`, `wrap` opcional (mueve todo el contenido) |
| `flip` | `axis`: `"x"` (espejo horizontal) o `"y"` |
| `clear` | deja la celda transparente |

Para borrar píxeles usa `"color": "transparent"`. No escribe en capas bloqueadas.

### Intermedios: `tween`

`tween <p> --from A --to B --frames N [--mode color|layer]` inserta N frames justo después de A. En modo
`color` (por defecto) separa cada capa en partes (grupos de píxeles del mismo color que se tocan), empareja
cada parte de A con la más parecida de B y la mueve en línea recta. En modo `layer` mueve cada capa entera.
Las partes que solo existen en A se ven en la primera mitad y las que solo existen en B en la segunda. Sirve
como punto de partida: casi siempre hay que retocar los intermedios con `pixels-set`.

### Paleta

| Comando | Qué hace |
|---|---|
| `palette <p> list` | Paleta con cuántos píxeles usa cada color, y los usados fuera de ella. |
| `palette <p> rare [--max-percent P]` | Colores que ocupan P % o menos de los píxeles (por defecto 1 %): candidatos a unificar. |
| `palette <p> reduce --colors N` | Deja los N colores más usados y pasa el resto al más cercano de esos. |
| `palette <p> remap (--palette f.gpl\|f.hex \| --colors "#a,#b")` | Cambia la paleta y lleva cada color al más cercano de la nueva. Usar solo si lo piden. |

Todos los comandos que modifican aceptan `--dry-run`.

## Ejemplos

### 1. "El personaje camina muy rígido, dale más vida"

```bash
node "$PF" info sprites/heroe
node "$PF" render-sheet sprites/heroe --out /tmp/antes.png      # mirar la hoja
```

Plan (en texto, para la persona): "El ciclo tiene 4 frames sin rebote. Subo el cuerpo 1 px en los frames de
paso (2 y 4), y alargo los contactos (1 y 3) a 150 ms. Solo colores de la paleta."

```bash
# Frame 2: subir 1 px la capa Personaje y redibujar las piernas para que los pies sigan en el suelo.
# subir-torso.json: [{"op":"shift","dx":0,"dy":-1}, {"op":"line","x0":6,"y0":15,"x1":9,"y1":15,"color":"#5f574f"}]
node "$PF" pixels-set sprites/heroe --frame 2 --layer Personaje --ops subir-torso.json --dry-run
node "$PF" pixels-set sprites/heroe --frame 2 --layer Personaje --ops subir-torso.json
node "$PF" set-duration sprites/heroe --frame 1 --ms 150
node "$PF" set-duration sprites/heroe --frame 3 --ms 150
node "$PF" render-sheet sprites/heroe --out /tmp/despues.png     # mirar y comparar
node "$PF" diff sprites/.pixforge-backup/heroe-<fecha> sprites/heroe
node "$PF" validate sprites/heroe
```

### 2. "Haz que la pelota rebote en 8 frames en vez de 2"

```bash
node "$PF" info juego/pelota.zip
node "$PF" render-sheet juego/pelota.zip --out /tmp/pelota.png
# Frame 1: pelota arriba; frame 2: pelota en el suelo.
node "$PF" tween juego/pelota.zip --from 1 --to 2 --frames 3      # caída: frames 2-4 nuevos
node "$PF" frame-duplicate juego/pelota.zip --frame 5             # copia del contacto para aplastar
node "$PF" pixels-set juego/pelota.zip --frame 6 --layer l1 --json-ops '[{"op":"clear"},{"op":"fillRect","x":5,"y":13,"w":7,"h":3,"color":"#ff004d"}]'
node "$PF" render-sheet juego/pelota.zip --out /tmp/pelota2.png   # revisar arco y squash
node "$PF" set-duration juego/pelota.zip --frame 6 --ms 60
node "$PF" validate juego/pelota.zip
```

Después: explicar qué frames se agregaron, por qué el frame aplastado dura menos, y dónde quedó el respaldo.

## Proyecto de ejemplo

`examples/caminante` en el repositorio de PixelForge: 16x16, 2 capas (Sombra y Personaje), ciclo de caminar de
4 frames con el tag `caminar`, paleta PICO-8. Sirve para probar los comandos.
