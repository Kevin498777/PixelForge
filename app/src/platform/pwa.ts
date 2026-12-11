// Registers the service worker (only in the build, over http/https, not in the
// Android app) and offers to reload when a new version has been downloaded.
import { isNative } from './native';
/**
 * `showUpdate` shows the offer; its `apply` runs `beforeReload` (e.g. write the
 * autosave, so unsaved work is offered for recovery after the reload) and then
 * switches to the new version, which reloads the page.
 */
export function registerServiceWorker(
  beforeReload: () => Promise<void>,
  showUpdate: (apply: () => void) => void,
): void {
  // The Android app serves its files from the APK (https://localhost): no service worker there.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !location.protocol.startsWith('http') || isNative()) {
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        const offer = (worker: ServiceWorker): void => {
          showUpdate(() => {
            void beforeReload().then(() => worker.postMessage('skipWaiting'));
          });
        };
        // A version already waiting from an earlier visit.
        if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          worker?.addEventListener('statechange', () => {
            // With no controller this is the first install: nothing to update.
            if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
          });
        });
        // Look for updates when the app comes back to the foreground.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') void registration.update();
        });
      })
      .catch((error: unknown) => console.warn('No se pudo registrar el service worker', error));

    // The first install also changes the controller (clients.claim) but the page
    // already runs this version: reloading then would interrupt the first drawing.
    // Only a switch from an older version reloads.
    let hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (reloading) return;
      reloading = true;
      location.reload();
    });
  });
}
