/**
 * Lets the app open without a connection. A new release takes over the next time the app is opened, or while
 * it's in the background, so the screen never reloads in front of someone.
 */
let registration: ServiceWorkerRegistration | undefined;

export async function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

  const isFirstInstall = !navigator.serviceWorker.controller;
  let isOutdated = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!isFirstInstall) isOutdated = true;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      checkForNewRelease();
      return;
    }
    // An open sheet may hold something half filled in.
    if (isOutdated && !document.querySelector("dialog[open]")) window.location.reload();
  });

  try {
    registration = await navigator.serviceWorker.register("/sw.js");
  } catch (error) {
    console.error("The app won't open without a connection", error);
  }
}

export function checkForNewRelease() {
  // Fails without a connection; the next check will do.
  registration?.update().catch(() => {});
}
