# Instalar la skill de PixelForge en Claude Code

La skill permite que Claude Code lea, revise y modifique proyectos pixproj (carpetas con `project.json` y
`frames/*.png`, o `.zip`) para mejorar o crear animaciones. Trae una CLI de un solo archivo
(`scripts/pixelforge.mjs`) que solo necesita Node.js: no hay que instalar dependencias.

## 1. Requisitos

- **Claude Code** instalado y funcionando (`claude --version` en una terminal).
- **Node.js 20 o superior** (`node --version`). Si no lo tienes, instálalo desde nodejs.org (versión LTS).
- **La carpeta de la skill**: `skill/pixelforge` de este repositorio. Contiene `SKILL.md` y `scripts/`.
  Si no tienes el repositorio, clónalo: `git clone https://github.com/Kevin498777/PixelForge.git`.

No hace falta correr `npm install` para usar la skill: `scripts/pixelforge.mjs` ya incluye todo.

## 2. Dónde se instala

Claude Code busca skills en dos lugares:

| Tipo | Carpeta | Para qué |
|---|---|---|
| Personal | `~/.claude/skills/pixelforge` | Disponible en todos tus proyectos. Recomendado. |
| De un proyecto | `<proyecto>/.claude/skills/pixelforge` | Solo dentro de ese proyecto (se puede subir a git y compartir). |

`~` es tu carpeta de usuario: `C:\Users\<tu-usuario>` en Windows, `/Users/<tu-usuario>` en macOS y
`/home/<tu-usuario>` en Linux.

## 3. Instalar paso a paso

Abre una terminal en la carpeta raíz del repositorio de PixelForge.

### Windows (PowerShell)

1. Crea la carpeta de skills si no existe:

   ```powershell
   New-Item -ItemType Directory -Force "$HOME\.claude\skills"
   ```

2. Si ya tenías una versión instalada, respáldala (si no, salta este paso):

   ```powershell
   Rename-Item "$HOME\.claude\skills\pixelforge" "pixelforge-respaldo-$(Get-Date -Format yyyyMMdd-HHmmss)"
   ```

3. Copia la skill:

   ```powershell
   Copy-Item -Recurse "skill\pixelforge" "$HOME\.claude\skills\pixelforge"
   ```

### macOS y Linux (Terminal)

1. Crea la carpeta de skills si no existe:

   ```bash
   mkdir -p ~/.claude/skills
   ```

2. Si ya tenías una versión instalada, respáldala (si no, salta este paso):

   ```bash
   mv ~/.claude/skills/pixelforge ~/.claude/skills/pixelforge-respaldo-$(date +%Y%m%d-%H%M%S)
   ```

3. Copia la skill:

   ```bash
   cp -R skill/pixelforge ~/.claude/skills/pixelforge
   ```

Para instalarla solo en un proyecto, cambia el destino por `<proyecto>/.claude/skills/pixelforge`.

## 4. Comprobar que funciona

1. La carpeta debe tener esta forma:

   ```
   pixelforge/
     SKILL.md
     scripts/
       pixelforge.mjs
       src/            (código fuente; no se usa al ejecutar)
   ```

2. Prueba la CLI con el proyecto de ejemplo del repositorio:

   Windows:

   ```powershell
   node "$HOME\.claude\skills\pixelforge\scripts\pixelforge.mjs" info skill\examples\caminante
   ```

   macOS y Linux:

   ```bash
   node ~/.claude/skills/pixelforge/scripts/pixelforge.mjs info skill/examples/caminante
   ```

   Debe mostrar `Proyecto "Caminante"`, un lienzo de 16x16 y 4 frames.

3. Abre Claude Code (o reinícialo si ya estaba abierto, para que cargue la skill nueva) y pregunta:
   "¿Qué skills tienes disponibles?". En la lista debe aparecer `pixelforge`.

## 5. Usarla en Claude Code

No hace falta nombrar la skill: Claude la usa cuando el pedido trata de animaciones o proyectos pixproj.
Ejemplos de pedidos:

- "Revisa la animación de `sprites/heroe` y dime qué mejorarías."
- "El ciclo de caminar de `sprites/heroe` se ve rígido: agrega rebote y balanceo de brazos."
- "Genera 3 frames intermedios entre el 1 y el 2 de `pelota.zip` y corrige el arco."
- "Reduce la paleta de `enemigo` a 8 colores."

### Ejemplo completo

Pedido: "Mejora el ciclo de caminar de `skill/examples/caminante`".

Lo que hace Claude, en orden:

1. Ejecuta `info` y `render-sheet` y mira la imagen de la hoja para entender el sprite.
2. Te explica un plan en texto (por ejemplo: "balanceo de brazos en los frames 1 y 3, solo con colores de la
   paleta PICO-8").
3. Aplica los cambios con `pixels-set`. Cada cambio crea antes un respaldo en
   `skill/examples/.pixforge-backup/caminante-<fecha>/`.
4. Vuelve a renderizar, compara con el respaldo (`diff`) y corrige si hace falta.
5. Termina con `validate` y te dice qué cambió y dónde quedó el respaldo.

Para abrir el resultado, carga la carpeta del proyecto en el editor PixelForge (botón Abrir).

### Reglas que sigue la skill

- Nunca modifica un proyecto sin respaldarlo antes en `.pixforge-backup/`, junto al proyecto.
- No usa colores fuera de la paleta ni cambia el tamaño del lienzo, salvo que lo pidas expresamente.
- Renderiza y revisa después de cada cambio.

### Recuperar una versión anterior

Cada respaldo es una copia completa. Para volver atrás, cierra el proyecto en el editor y copia el contenido
de `.pixforge-backup/<nombre>-<fecha>/` sobre la carpeta del proyecto (o el `.zip` respaldado sobre el `.zip`).

## 6. Actualizar

Cuando el repositorio tenga una versión nueva de la skill:

1. Actualiza el repositorio (`git pull`).
2. Respalda la versión instalada y copia la nueva, igual que en el paso 3 (pasos 2 y 3 de tu sistema).
3. Comprueba con el paso 4 y reinicia Claude Code.

Si modificas el código de la CLI (`skill/pixelforge/scripts/src`), vuelve a generar el archivo empaquetado
con `npm run build:skill` antes de copiar. `npm test` avisa si `pixelforge.mjs` quedó desactualizado.

## 7. Desinstalar

Borra la carpeta de la skill (los proyectos y sus respaldos no se tocan):

Windows:

```powershell
Remove-Item -Recurse "$HOME\.claude\skills\pixelforge"
```

macOS y Linux:

```bash
rm -r ~/.claude/skills/pixelforge
```

Reinicia Claude Code para que deje de cargarla. Las carpetas `pixelforge-respaldo-*` también se pueden
borrar si ya no las necesitas.

## 8. Problemas comunes

| Problema | Causa y solución |
|---|---|
| `node` no se reconoce como comando | Node.js no está instalado o no está en el PATH. Instálalo y abre una terminal nueva. |
| `SyntaxError` o `Unexpected token` al ejecutar la CLI | Node.js es muy viejo. Necesitas la versión 20 o superior (`node --version`). |
| `Cannot find module ...pixelforge.mjs` | La ruta está mal o la copia quedó en un nivel de más (por ejemplo `pixelforge/pixelforge/SKILL.md`). Revisa la forma del paso 4. |
| Claude no usa la skill | Reinicia Claude Code. Comprueba que `SKILL.md` esté directamente en `~/.claude/skills/pixelforge/`. Puedes pedirlo explícito: "usa la skill pixelforge". |
| `Error: ... no está en la paleta del proyecto` | La skill protege la paleta. Si de verdad quieres un color nuevo, dilo en el pedido ("puedes agregar colores"). |
| `No se pudo crear el respaldo ... no se modificó nada` | No hay permiso de escritura en la carpeta que contiene el proyecto, o el disco está lleno. Mueve el proyecto a una carpeta tuya. |
| `Error: proyecto inválido` | El `project.json` está dañado o le faltan PNG. El mensaje dice qué campo falla. Restaura un respaldo o ábrelo en el editor. |
| En Windows, PowerShell no permite ejecutar scripts | No afecta: la CLI se ejecuta con `node`, no como script de PowerShell. |
| macOS o Linux: `Permission denied` al copiar | La carpeta `~/.claude` pertenece a otro usuario (por ejemplo, creada con `sudo`). Corrige el dueño con `sudo chown -R $USER ~/.claude`. |

## 9. Referencia

- Lista completa de comandos y operaciones: `skill/pixelforge/SKILL.md` o `node pixelforge.mjs help`.
- Formato pixproj: [FORMATO.md](FORMATO.md).
