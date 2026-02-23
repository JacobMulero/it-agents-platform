export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;

  try {
    await navigator.serviceWorker.register('/sw.js');
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('Service worker registration failed', error);
  }
}
