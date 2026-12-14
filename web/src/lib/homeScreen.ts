// Safari on iPhone and iPad deletes everything a site has saved (progress,
// lists, pictures kept for offline use) after 7 days of Safari use without
// a visit to that site: WebKit's tracking prevention. An app added to the
// Home Screen isn't part of Safari and keeps its data. Its storage is its
// own, though: adding it doesn't bring over what was saved in Safari.

/**
 * True in the app added to the Home Screen (or installed, on Android and
 * computers), false in a browser tab. The same test the CSS makes.
 */
export function isInstalled(): boolean {
  return matchMedia('(display-mode: standalone)').matches;
}

/**
 * True on an iPhone or iPad in a browser tab, where saved data can be
 * deleted, and false in the app added to the Home Screen. Other browsers
 * on iPhone are built on Safari's engine; whether they delete too isn't
 * known, so they count as well.
 */
export function inIosBrowserTab(): boolean {
  const agent = navigator.userAgent;
  const iPhoneOrIPad =
    /iPhone|iPad|iPod/.test(agent) ||
    // An iPad's Safari asks for the computer version of sites, so it
    // says it is a Mac; a Mac has no touch screen
    (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  return iPhoneOrIPad && !isInstalled();
}

/**
 * Asks the browser to keep the app's data even when the device runs
 * short of space, when it would otherwise clear the sites used least.
 * The browser decides without asking the player, from how the app is
 * used: Safari mostly says yes to an app on the Home Screen, and was
 * reported to forget it after a reload, so it is asked on every start.
 * Not in a browser tab, where Firefox asks the player, out of nowhere.
 * Nothing relies on the answer: the backup is what keeps data safe.
 */
export function askToKeepData(): void {
  if (!isInstalled() || !('storage' in navigator) || !('persist' in navigator.storage)) return;
  navigator.storage
    .persisted()
    .then((kept) => kept || navigator.storage.persist())
    // Not kept, then: as before
    .catch(() => {});
}
