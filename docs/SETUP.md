# Preparar PixelForge en una computadora nueva

Guía para dejar listo el entorno antes de empezar la Fase 0. Hazla en orden.

## 1. Llevar el repositorio a la otra laptop

Todavía no hay un repositorio en GitHub, así que elige una opción:

- **Opción A (recomendada): USB o Drive.** Copia la carpeta `PixelForge` **completa**, incluida la carpeta oculta `.git`. Por ejemplo, puedes ponerla en `D:\Proyectos\PixelForge` o en `C:\Proyectos\PixelForge`.
- **Opción B:** si ya creaste el repositorio en GitHub (paso 4), en la laptop nueva ejecuta `git clone https://github.com/<tu-usuario>/PixelForge.git`.

## 2. Instalar lo necesario

Abre PowerShell dentro de la carpeta del proyecto y ejecuta:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup\instalar-entorno.ps1
```

| Programa | Para qué sirve |
|---|---|
| Git | Control de versiones |
| Node.js LTS (con npm) | Ejecutar, probar y compilar el proyecto |
| GitHub CLI (`gh`) | Crear el repositorio en GitHub y subirlo |
| Visual Studio Code | Editor de código. Agrega `-SinVSCode` si no lo quieres. |
| Claude Code | El asistente que construye el proyecto |

Las herramientas de Android (JDK 21 y Android Studio) solo se necesitan en la **Fase 7**. Ese día ejecuta el script con `-ConAndroid`.

Cuando termine, **cierra la terminal y abre una nueva** para que reconozca los programas. Después comprueba que todo responde:

```powershell
git --version; node -v; npm -v; gh --version; claude --version
```

## 3. Configurar tu identidad en git

Si copiaste la carpeta (opción A), la identidad ya está guardada en la configuración del repositorio. Compruébala:

```powershell
git config user.email   # debe mostrar kevinbrianip498@gmail.com
```

Si no aparece, o si clonaste el repositorio, configúrala:

```powershell
git config user.name "Kevin Ibarra Pineda"
git config user.email "kevinbrianip498@gmail.com"
```

Si git muestra el error *dubious ownership*, ejecuta:

```powershell
git config --global --add safe.directory "<ruta completa del proyecto>"
```

## 4. Crear el repositorio en GitHub y subirlo

Inicia sesión con la cuenta de GitHub asociada a `kevinbrianip498@gmail.com`:

```powershell
gh auth login        # elige: GitHub.com > HTTPS > Login with a web browser
```

Desde la carpeta del proyecto, crea el repositorio **privado** y sube `main`:

```powershell
gh repo create PixelForge --private --source . --remote origin --push
```

## 5. Empezar la Fase 0 con Claude Code

```powershell
claude
```

Dentro de Claude Code, escribe algo como:

> Lee CLAUDE.md y el archivo de prompts. Vamos a empezar la Fase 0 en la rama `fase-0-base`.

Después pega el prompt de la Fase 0 del archivo `Prompts para Claude Code Editor de Pixel Art + Skill.md`.

## Decisiones ya tomadas (para la Fase 0)

- Monorepo con **npm workspaces** (sin pnpm).
- Dependencias de la Fase 0 ya aprobadas: zod, pngjs, Vitest, ESLint y Prettier.
- `CLAUDE.md` ya existe: se conserva y solo se amplía.
- Los ids de capa son texto corto (`l1`, `l2`…). Ejemplo de archivo: `frame000_layerl1.png`.
- `/core` trabaja con píxeles RGBA en memoria y sin depender de Node ni del navegador. `pngjs` solo se usa en el adaptador de Node.
