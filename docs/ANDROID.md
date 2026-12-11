# Compilar e instalar la app Android

PixelForge para Android es la misma app web empaquetada con Capacitor 8. El proyecto Android está en
`app/android` y se actualiza solo con los scripts de abajo: no hace falta tocarlo en Android Studio.

Qué cambia en Android respecto del navegador:

- **Guardar** escribe el proyecto como `.pixproj.zip` en `Documentos/PixelForge` del teléfono. Desde ahí lo ves
  con cualquier gestor de archivos o al conectar el teléfono por USB.
- **Abrir** usa el selector de archivos de Android: sirve para un `.zip` de Documentos, Descargas o Drive.
- **Exportar** (PNG, spritesheet, GIF, secuencia, video y `Proyecto completo (.pixproj.zip)`) abre el menú
  Compartir. Desde ahí lo guardas en Drive o en Archivos ("Guardar en...") o lo envías a otra app. Así pasas un
  proyecto al computador.
- El botón **Pantalla completa** (barra superior) activa el modo inmersivo: esconde la barra de estado y la de
  navegación. Deslizando desde el borde se ven un momento.
- La pantalla gira libremente (vertical y horizontal). Las barras del sistema son oscuras.
- El autoguardado y Recientes funcionan igual que en el navegador.

## 1. Requisitos (una sola vez)

| Herramienta | Versión | Para qué |
|---|---|---|
| Node.js | 22 o superior | Compilar la app web y correr Capacitor. Ya lo tienes si usas el editor. |
| Android Studio | Reciente (2025 o posterior) | Trae Java 21 (JBR) y el Android SDK. |
| Android SDK | Plataforma 36 y build-tools | Lo descarga Android Studio. |
| Java (JDK) | 21 | Lo usa Gradle. Sirve el que trae Android Studio. |

### Windows

1. Si todavía no lo hiciste, instala el entorno con el script del repositorio (instala OpenJDK 21 y Android
   Studio con winget):

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup\instalar-entorno.ps1 -ConAndroid
   ```

2. Abre **Android Studio** una vez y completa el asistente ("Standard"). Eso descarga el SDK en
   `C:\Users\<usuario>\AppData\Local\Android\Sdk` y acepta las licencias.
3. Para usar `adb` desde la terminal, agrega platform-tools al PATH de tu usuario (una vez; luego abre otra
   terminal):

   ```powershell
   [Environment]::SetEnvironmentVariable('ANDROID_HOME', "$env:LOCALAPPDATA\Android\Sdk", 'User')
   [Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path','User') + ";$env:LOCALAPPDATA\Android\Sdk\platform-tools", 'User')
   ```

### macOS

1. Instala Android Studio desde developer.android.com/studio (o `brew install --cask android-studio`) y ábrelo
   una vez ("Standard"). El SDK queda en `~/Library/Android/sdk`.
2. En `~/.zshrc`:

   ```bash
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export PATH="$PATH:$ANDROID_HOME/platform-tools"
   ```

### Linux

1. Descarga Android Studio, descomprímelo en `~/android-studio` y ejecuta `~/android-studio/bin/studio.sh` una
   vez ("Standard"). El SDK queda en `~/Android/Sdk`.
2. En `~/.bashrc`:

   ```bash
   export ANDROID_HOME="$HOME/Android/Sdk"
   export PATH="$PATH:$ANDROID_HOME/platform-tools"
   ```

**Variables de entorno.** Los scripts encuentran Java y el SDK solos: si `JAVA_HOME` no está definido o no es
Java 17-21, usan el Java de Android Studio. Si `ANDROID_HOME` no está, usan la carpeta del SDK por defecto. Solo
tienes que definirlas si instalaste algo en otro lugar.

## 2. Compilar

Desde la raíz del repositorio, después de `npm install`:

| Comando | Qué hace |
|---|---|
| `npm run cap:sync` | Compila la app web y la copia a `app/android`. Úsalo antes de abrir el proyecto en Android Studio. |
| `npm run android:debug` | Lo anterior más un APK de depuración: `app/android/app/build/outputs/apk/debug/app-debug.apk`. |
| `npm run android:release` | Lo anterior más un APK de release, firmado si configuraste la keystore (sección 3). |

La primera compilación tarda varios minutos porque Gradle descarga sus dependencias. Las siguientes, menos de
un minuto.

El APK de depuración se instala sin más pasos (sección 4). Sirve para usar la app en tu teléfono; para
publicarla en Google Play hace falta el de release firmado.

## 3. Keystore y APK de release firmado

La keystore es el archivo con la clave que firma la app. Android solo acepta actualizaciones firmadas con la
misma clave. **Si la pierdes, o pierdes su contraseña, no podrás actualizar la app instalada ni la de Google
Play.** Guarda una copia del archivo y de la contraseña fuera del computador.

### 3.1 Crear la keystore (una sola vez)

Elige una contraseña larga (por ejemplo, una frase de 4 o 5 palabras con números) y guárdala en tu gestor de
contraseñas. No la escribas en archivos del repositorio.

Windows (PowerShell):

```powershell
New-Item -ItemType Directory -Force "$HOME\keystores"
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "$HOME\keystores\pixelforge-release.jks" -alias pixelforge -keyalg RSA -keysize 2048 -validity 10000
```

macOS:

```bash
mkdir -p ~/keystores
"/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool" -genkeypair -v -keystore ~/keystores/pixelforge-release.jks -alias pixelforge -keyalg RSA -keysize 2048 -validity 10000
```

Linux: igual que macOS, con `~/android-studio/jbr/bin/keytool`.

keytool pide la contraseña dos veces y luego nombre, organización, ciudad y país. Puedes dejar todo vacío salvo
el nombre. Al final pregunta si es correcto: responde `sí` (o `yes`). Con el formato por defecto (PKCS12), la
clave usa la misma contraseña que la keystore.

Resultado: `C:\Users\<usuario>\keystores\pixelforge-release.jks`, alias `pixelforge`. Está fuera del
repositorio y `.gitignore` excluye `*.jks` por si acaso.

### 3.2 Decirle a Gradle dónde está

**Opción A: archivo `app/android/keystore.properties`.** Es cómodo en tu computador y git lo ignora. Créalo con:

```properties
storeFile=C:/Users/<usuario>/keystores/pixelforge-release.jks
storePassword=<tu contraseña>
keyAlias=pixelforge
keyPassword=<tu contraseña>
```

Usa `/` en la ruta, también en Windows. El archivo tiene la contraseña en texto plano: déjalo solo en tu
computador.

**Opción B: variables de entorno.** Así la contraseña no queda en ningún archivo. Defínelas solo en la
terminal donde compilas:

```powershell
$env:PIXELFORGE_KEYSTORE_FILE = "$HOME\keystores\pixelforge-release.jks"
$env:PIXELFORGE_KEYSTORE_PASSWORD = Read-Host "Contraseña de la keystore"
npm run android:release
```

`PIXELFORGE_KEY_ALIAS` vale `pixelforge` si no la defines, y `PIXELFORGE_KEY_PASSWORD` toma la de la keystore.
Las variables tienen prioridad sobre el archivo.

### 3.3 Compilar y comprobar la firma

```powershell
npm run android:release
```

Si encuentra la keystore, deja `app/android/app/build/outputs/apk/release/app-release.apk` firmado. Si no la
encuentra, deja `app-release-unsigned.apk` y lo avisa. Ese APK no se puede instalar.

Para comprobar la firma (la versión de build-tools puede ser otra):

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.1.0\apksigner.bat" verify --print-certs app\android\app\build\outputs\apk\release\app-release.apk
```

Debe mostrar tu nombre en `Signer #1 certificate DN`.

## 4. Instalar en el teléfono

### Por USB con adb

1. En el teléfono, activa las opciones de desarrollador: Ajustes > Acerca del teléfono > toca 7 veces
   "Número de compilación".
2. Ajustes > Sistema > Opciones de desarrollador > activa **Depuración por USB**.
3. Conecta el cable y acepta el aviso "¿Permitir depuración por USB?" en el teléfono.
4. Comprueba que se ve y luego instala (`-r` reemplaza la versión anterior y conserva los datos):

   ```powershell
   adb devices
   adb install -r app\android\app\build\outputs\apk\debug\app-debug.apk
   ```

   Para el release, usa la ruta de `app-release.apk`.

### Sin cable

Copia el APK al teléfono (Drive, correo o USB como archivo) y ábrelo desde Archivos. Android pide permitir
"instalar apps desconocidas" para esa app. Actívalo solo para la instalación.

**Debug y release no se reemplazan entre sí** porque están firmados con claves distintas. Para pasar de uno a
otro, primero exporta tus proyectos (Exportar > Proyecto completo) y desinstala la app.

## 5. Compilar en GitHub Actions (sin Android Studio)

El workflow `.github/workflows/android.yml` compila en los servidores de GitHub:

- En cada push a `main` o a una rama `fase-*`, y a mano desde GitHub (Actions > Android APK > Run workflow).
- Pasa lint y pruebas y compila el **APK de depuración**. Lo publica como artefacto `pixelforge-debug-apk`.
- Si están los secretos de la keystore, compila también el **APK de release firmado**
  (`pixelforge-release-apk`). El número de versión es el número de ejecución del workflow.

Para descargarlo: pestaña **Actions** del repositorio > la ejecución > sección **Artifacts**. Se baja un `.zip`
con el APK adentro. Los artefactos duran 90 días.

### Secretos para el release firmado

En GitHub: Settings > Secrets and variables > Actions > New repository secret. Crea estos cuatro:

| Secreto | Valor |
|---|---|
| `PIXELFORGE_KEYSTORE_BASE64` | El archivo `.jks` en base64 (ver abajo). |
| `PIXELFORGE_KEYSTORE_PASSWORD` | La contraseña de la keystore. |
| `PIXELFORGE_KEY_ALIAS` | `pixelforge` |
| `PIXELFORGE_KEY_PASSWORD` | La contraseña de la clave (la misma, con PKCS12). |

Para obtener el base64 y copiarlo al portapapeles:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\keystores\pixelforge-release.jks")) | Set-Clipboard
```

En macOS: `base64 -i ~/keystores/pixelforge-release.jks | pbcopy`.

Los secretos no se ven en los registros. El workflow escribe la keystore en una carpeta temporal y la borra al
terminar. Sin secretos, el workflow solo compila el APK de depuración.

## 5b. Prueba automática en el emulador

`npm run android:e2e` instala el APK de depuración en el único dispositivo que muestre `adb devices` (emulador o teléfono con depuración USB) y lo maneja con toques reales: tutorial, pintar y guardar, deshacer con dos dedos y rehacer con tres, balde con zoom, botón Atrás, recuperar el trabajo después de que Android cierra la app, girar, pantalla completa, Compartir, Abrir, Recientes, memoria y que no haya errores ni avisos de "no responde". Lee los archivos guardados con la CLI de la skill.

Borra los datos de la app y escribe `Documentos/PixelForge/e2e-*.pixproj.zip`, así que úsalo en un emulador o en un teléfono donde eso no importe. Para arrancar el emulador sin ventana:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd Medium_Phone_API_36.1 -no-window -no-snapshot -gpu host
```

`-gpu host` usa la tarjeta gráfica; sin ella el emulador dibuja por software y puede mostrar avisos de "no responde" que no son de la app.

## 6. Problemas comunes

| Problema | Causa y solución |
|---|---|
| `SDK location not found` o `No encontré el Android SDK` | Android Studio nunca descargó el SDK. Ábrelo y completa el asistente, o define `ANDROID_HOME` con la ruta del SDK. |
| `Failed to find target with hash string 'android-36'` o falta una plataforma | Gradle la descarga solo si las licencias están aceptadas. Si no, en Android Studio: Settings > Languages & Frameworks > Android SDK > marca "Android 16 (API 36)" > Apply. |
| `License for package ... not accepted` | Acepta las licencias: Android Studio > SDK Manager > SDK Tools > marca "Android SDK Command-line Tools" > Apply. Luego `& "$env:LOCALAPPDATA\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat" --licenses` y responde `y`. |
| `Unsupported class file major version 69` o errores raros de Gradle con Java | Gradle corre con un Java demasiado nuevo (por ejemplo 25). El script ya usa el Java de Android Studio. Si definiste `JAVA_HOME` a mano, apúntalo a Java 21 (`C:\Program Files\Android\Android Studio\jbr`). |
| `Minimum supported Gradle version is ...` o `requires Java 17` | No cambies las versiones del proyecto: Capacitor 8 fija Gradle 8.14 y Android Gradle Plugin 8.13. Borra `app/android/.gradle` y `%USERPROFILE%\.gradle\caches` y vuelve a compilar. |
| `gradlew` sin permiso de ejecución (macOS o Linux) | `chmod +x app/android/gradlew` |
| `adb` no se reconoce | platform-tools no está en el PATH (sección 1). O usa la ruta completa: `& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"`. |
| `adb devices` muestra `unauthorized` | Desbloquea el teléfono y acepta el aviso de depuración. Si no aparece, revoca las autorizaciones en Opciones de desarrollador y vuelve a conectar. |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Hay una versión firmada con otra clave (debug contra release). Exporta tus proyectos, desinstala la app y vuelve a instalar. |
| `INSTALL_FAILED_VERSION_DOWNGRADE` | Ya hay instalada una versión más nueva (por ejemplo, una de GitHub Actions). Desinstala primero o usa `adb install -r -d`. |
| "Sin permiso de almacenamiento" al guardar (Android 10 o anterior) | Acepta el permiso de archivos cuando la app lo pide. Si lo negaste: Ajustes > Apps > PixelForge > Permisos > Archivos. En Android 11 y posteriores no se pide permiso. |
| El proyecto guardado no aparece en Documentos/PixelForge al conectar por USB | El explorador del computador a veces muestra una lista vieja. Desconecta y vuelve a conectar, o reinicia el teléfono. |
| Cambios en el código no aparecen en el teléfono | Vuelve a correr `npm run android:debug` (compila la web y sincroniza) y reinstala. |
| El workflow falla en "APK de release firmado" | Revisa los cuatro secretos. El base64 debe ser del `.jks` completo, en una sola línea, sin espacios. |

## 7. Qué no se guarda en git

- `app/android/app/build/`, `app/android/.gradle/` y `local.properties`: se generan al compilar.
- `app/android/app/src/main/assets/public/`: copia de `app/dist`, la regenera `npm run cap:sync`.
- `keystore.properties`, `*.jks` y `*.keystore`: la firma es tuya y nunca va al repositorio.

Los íconos y las pantallas de carga de Android los dibuja `npm run icons -w app` (mismo dibujo que los de la
web) y sí se guardan en git.
