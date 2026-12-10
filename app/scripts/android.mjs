// Builds the Android app. Usage (from the repo root):
//   npm run cap:sync        build the web app and copy it into app/android
//   npm run android:debug   ...and compile a debug APK (installable, not for stores)
//   npm run android:release ...and compile a release APK, signed if a keystore is set up
// Finds Java 21 and the Android SDK on its own when JAVA_HOME / ANDROID_HOME are not set
// (Android Studio's bundled Java and the SDK in its default folder). See docs/ANDROID.md.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = join(appDir, 'android');
const mode = process.argv[2] ?? 'sync';
const isWindows = platform() === 'win32';

function fail(message) {
  console.error(`\nError: ${message}`);
  process.exit(1);
}

function run(command, args, cwd, env = process.env) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit', shell: isWindows });
  if (result.status !== 0) fail(`"${command} ${args.join(' ')}" terminó con código ${result.status ?? '?'}.`);
}

/** Major Java version of a JDK folder (from its "release" file), or 0 if unknown. */
function javaMajor(home) {
  try {
    const match = /JAVA_VERSION="(\d+)/.exec(readFileSync(join(home, 'release'), 'utf8'));
    return match ? Number(match[1]) : 0;
  } catch {
    return 0;
  }
}

/** JDK for Gradle: JAVA_HOME if it is 17-21, otherwise Android Studio's bundled Java. */
function findJava() {
  const current = process.env.JAVA_HOME;
  if (current && javaMajor(current) >= 17 && javaMajor(current) <= 21) return current;
  const candidates =
    {
      win32: [join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Android', 'Android Studio', 'jbr')],
      darwin: ['/Applications/Android Studio.app/Contents/jbr/Contents/Home'],
      linux: [join(homedir(), 'android-studio', 'jbr'), '/opt/android-studio/jbr', '/usr/local/android-studio/jbr'],
    }[platform()] ?? [];
  const studio = candidates.find((dir) => javaMajor(dir) >= 17);
  if (studio) {
    if (current) console.log(`JAVA_HOME (${current}) no es Java 17-21; uso el Java de Android Studio.`);
    return studio;
  }
  if (current) {
    console.warn(
      `Aviso: JAVA_HOME apunta a Java ${javaMajor(current) || '?'}; Gradle puede fallar. Se recomienda Java 21.`,
    );
    return current;
  }
  fail('No encontré Java 21. Instala Android Studio (trae su propio Java) o define JAVA_HOME. Ver docs/ANDROID.md.');
}

/** Android SDK: ANDROID_HOME / ANDROID_SDK_ROOT, or the folder Android Studio uses by default. */
function findSdk() {
  const set = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  if (set && existsSync(set)) return set;
  const fallback = {
    win32: join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'Android', 'Sdk'),
    darwin: join(homedir(), 'Library', 'Android', 'sdk'),
    linux: join(homedir(), 'Android', 'Sdk'),
  }[platform()];
  if (fallback && existsSync(fallback)) return fallback;
  fail(
    'No encontré el Android SDK. Abre Android Studio una vez para descargarlo o define ANDROID_HOME. Ver docs/ANDROID.md.',
  );
}

if (!['sync', 'debug', 'release'].includes(mode)) fail(`Modo desconocido "${mode}": usa sync, debug o release.`);

run('npm', ['run', 'build'], appDir);
run('npx', ['cap', 'sync', 'android'], appDir);
if (mode === 'sync') process.exit(0);

const env = { ...process.env, JAVA_HOME: findJava(), ANDROID_HOME: findSdk() };
console.log(`\nJava: ${env.JAVA_HOME}\nAndroid SDK: ${env.ANDROID_HOME}`);
// Full path (quoted for cmd): Windows does not always look in the current folder.
const gradlew = isWindows ? `"${join(androidDir, 'gradlew.bat')}"` : './gradlew';
run(gradlew, [mode === 'debug' ? 'assembleDebug' : 'assembleRelease', '--console=plain'], androidDir, env);

const folder = join(androidDir, 'app', 'build', 'outputs', 'apk', mode);
const signed = join(folder, `app-${mode}.apk`);
const unsigned = join(folder, 'app-release-unsigned.apk');
if (existsSync(signed)) {
  console.log(`\nAPK listo: ${relative(process.cwd(), signed)}`);
  if (mode === 'debug') console.log('Instálalo con: adb install -r <ruta del APK>  (ver docs/ANDROID.md)');
} else if (existsSync(unsigned)) {
  console.log(`\nAPK de release SIN firmar: ${relative(process.cwd(), unsigned)}`);
  console.log(
    'No se encontró la keystore: crea android/keystore.properties o define las variables PIXELFORGE_KEYSTORE_* (docs/ANDROID.md).',
  );
} else {
  fail(`Gradle terminó pero no encontré el APK en ${folder}.`);
}
