// Android (Capacitor) side of the platform layer. Plugins load on demand, so the
// web build does not run any of this. Everything else in the app stays the same.
import { Capacitor, registerPlugin } from '@capacitor/core';

/** True inside the Android app; false in a browser (including the installed PWA). */
export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

/** Folder in the device's Documents where "Guardar" writes projects. */
export const DEVICE_FOLDER = 'PixelForge';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface OutFile {
  content: Uint8Array | string;
  name: string;
}

/**
 * Writes the files to the app cache and opens the Android share sheet with all of
 * them, so they can go to Drive, Files ("Guardar en..."), mail or chat.
 * Resolves quietly if the person closes the sheet.
 */
export async function shareFiles(files: readonly OutFile[]): Promise<void> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const uris: string[] = [];
  for (const file of files) {
    const bytes = typeof file.content === 'string' ? new TextEncoder().encode(file.content) : file.content;
    const result = await Filesystem.writeFile({
      path: `compartir/${file.name}`,
      data: toBase64(bytes),
      directory: Directory.Cache,
      recursive: true,
    });
    uris.push(result.uri);
  }
  try {
    await Share.share({ title: files[0]?.name ?? 'PixelForge', files: uris, dialogTitle: 'Compartir o guardar' });
  } catch (error) {
    // Closing the share sheet rejects with "Share canceled": not an error for the person.
    if (error instanceof Error && /cancel/i.test(error.message)) return;
    throw error;
  }
}

async function documents(): Promise<typeof import('@capacitor/filesystem')> {
  const fs = await import('@capacitor/filesystem');
  // Android 10 and older need the storage permission for Documents; newer versions do not ask.
  const status = await fs.Filesystem.checkPermissions();
  if (status.publicStorage !== 'granted' && (await fs.Filesystem.requestPermissions()).publicStorage !== 'granted') {
    throw new Error('Sin permiso de almacenamiento no se puede guardar en Documentos');
  }
  return fs;
}

/** Whether Documents/PixelForge/<name> exists. */
export async function deviceFileExists(name: string): Promise<boolean> {
  const { Filesystem, Directory } = await documents();
  try {
    // Listing the folder instead of stat(): a missing file is the usual case and must not log an error.
    const { files } = await Filesystem.readdir({ path: DEVICE_FOLDER, directory: Directory.Documents });
    return files.some((file) => file.name === name);
  } catch {
    return false; // no folder yet
  }
}

/** Writes Documents/PixelForge/<name>. Returns the path to show the person. */
export async function writeDeviceFile(name: string, bytes: Uint8Array): Promise<string> {
  const { Filesystem, Directory } = await documents();
  await Filesystem.writeFile({
    path: `${DEVICE_FOLDER}/${name}`,
    data: toBase64(bytes),
    directory: Directory.Documents,
    recursive: true,
  });
  return `Documentos/${DEVICE_FOLDER}/${name}`;
}

/** Reads Documents/PixelForge/<name>. */
export async function readDeviceFile(name: string): Promise<Uint8Array> {
  const { Filesystem, Directory } = await documents();
  const { data } = await Filesystem.readFile({ path: `${DEVICE_FOLDER}/${name}`, directory: Directory.Documents });
  return typeof data === 'string' ? fromBase64(data) : new Uint8Array(await data.arrayBuffer());
}

// --- Look of the Android app ---------------------------------------------------

interface ImmersivePlugin {
  set(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
}
/** Native plugin in android/app/src/main/java/com/pixelforge/app/ImmersivePlugin.java. */
const Immersive = registerPlugin<ImmersivePlugin>('Immersive');

/** Hides (or shows again) the status and navigation bars. */
export async function setImmersive(enabled: boolean): Promise<boolean> {
  return (await Immersive.set({ enabled })).enabled;
}

/** Hides the launch screen once the editor is drawn. */
export async function appReady(): Promise<void> {
  const { SplashScreen } = await import('@capacitor/splash-screen');
  await SplashScreen.hide();
}

// --- Back button -------------------------------------------------------------

interface BackButtonPlugin {
  ready(): Promise<void>;
  minimize(): Promise<void>;
}
/** Native plugin in android/app/src/main/java/com/pixelforge/app/BackButtonPlugin.java. */
const BackButton = registerPlugin<BackButtonPlugin>('BackButton');

/**
 * Takes over Android's Back button: each press calls `closeSomething`, which
 * closes the topmost open thing and returns true, or returns false when there
 * is nothing left, and then the app goes to the background.
 */
export function handleBackButton(closeSomething: () => boolean): void {
  window.addEventListener('pixelforgeback', () => {
    if (!closeSomething()) void BackButton.minimize();
  });
  void BackButton.ready();
}
