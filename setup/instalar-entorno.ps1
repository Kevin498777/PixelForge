<#
  PixelForge - instalador del entorno de desarrollo (Windows 10/11)

  Uso (PowerShell, NO hace falta abrirlo como administrador; winget pedira
  permiso UAC cuando lo necesite):

    powershell -ExecutionPolicy Bypass -File .\setup\instalar-entorno.ps1
    powershell -ExecutionPolicy Bypass -File .\setup\instalar-entorno.ps1 -ConAndroid

  Instala (si no estan ya):
    - Git
    - Node.js LTS (incluye npm)
    - GitHub CLI (gh) para crear/subir el repo
    - Visual Studio Code (opcional, se puede omitir con -SinVSCode)
    - Claude Code (instalador oficial)
  Con -ConAndroid ademas (solo necesario para la Fase 7):
    - Microsoft OpenJDK 21
    - Android Studio

  Nota: el archivo esta escrito sin acentos a proposito, para que
  Windows PowerShell 5.1 lo lea bien sin importar la codificacion.
#>
param(
    [switch]$ConAndroid,
    [switch]$SinVSCode
)

$ErrorActionPreference = 'Stop'

function Write-Step([string]$msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Write-Ok([string]$msg)   { Write-Host "    OK  $msg" -ForegroundColor Green }
function Write-Warn2([string]$msg){ Write-Host "    !!  $msg" -ForegroundColor Yellow }

function Update-SessionPath {
    # winget no refresca el PATH de la sesion actual; lo recargamos a mano.
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user    = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user"
}

function Install-WingetPackage([string]$id, [string]$name, [string]$command) {
    Write-Step "$name"
    if ($command -and (Get-Command $command -ErrorAction SilentlyContinue)) {
        Write-Ok "$name ya esta instalado"
        return
    }
    winget install --id $id --exact --source winget --silent `
        --accept-source-agreements --accept-package-agreements
    # 0 = instalado; -1978335189 = ya instalado / sin actualizacion disponible
    if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1978335189) {
        throw "Fallo la instalacion de $name (winget codigo $LASTEXITCODE)"
    }
    Update-SessionPath
    Write-Ok "$name instalado"
}

# --- Comprobaciones previas -------------------------------------------------
Write-Step 'Comprobando winget'
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    throw 'winget no esta disponible. Instala "App Installer" desde Microsoft Store y vuelve a ejecutar el script.'
}
Write-Ok 'winget disponible'

# --- Herramientas base ------------------------------------------------------
Install-WingetPackage 'Git.Git'           'Git'          'git'
Install-WingetPackage 'OpenJS.NodeJS.LTS' 'Node.js LTS'  'node'
Install-WingetPackage 'GitHub.cli'        'GitHub CLI'   'gh'
if (-not $SinVSCode) {
    Install-WingetPackage 'Microsoft.VisualStudioCode' 'Visual Studio Code' 'code'
}

# --- Claude Code (instalador oficial nativo) --------------------------------
Write-Step 'Claude Code'
if (Get-Command claude -ErrorAction SilentlyContinue) {
    Write-Ok 'Claude Code ya esta instalado'
} else {
    Invoke-RestMethod https://claude.ai/install.ps1 | Invoke-Expression
    Update-SessionPath
    Write-Ok 'Claude Code instalado'
}

# --- Android (Fase 7) -------------------------------------------------------
if ($ConAndroid) {
    Install-WingetPackage 'Microsoft.OpenJDK.21' 'OpenJDK 21'     'java'
    Install-WingetPackage 'Google.AndroidStudio' 'Android Studio' ''
    Write-Warn2 'Abre Android Studio una vez para descargar el Android SDK (ver docs/ANDROID.md en la Fase 7).'
}

# --- Resumen ----------------------------------------------------------------
Write-Step 'Versiones instaladas'
foreach ($cmd in @('git', 'node', 'npm', 'gh', 'claude')) {
    if (Get-Command $cmd -ErrorAction SilentlyContinue) {
        $version = (& $cmd --version 2>$null | Select-Object -First 1)
        Write-Ok "$cmd $version"
    } else {
        Write-Warn2 "$cmd no se encuentra en el PATH (cierra y abre la terminal y revisa de nuevo)"
    }
}

Write-Host "`nListo. Siguiente paso: abre una terminal NUEVA y sigue docs/SETUP.md (paso 3 en adelante)." -ForegroundColor Cyan
