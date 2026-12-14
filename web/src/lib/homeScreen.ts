// Safari on iPhone and iPad deletes everything a site has saved (progress,
// lists, pictures kept for offline use) after 7 days of Safari use without
// a visit to that site: WebKit's tracking prevention. An app added to the
// Home Screen isn't part of Safari and keeps its data. Its storage is its
// own, though: adding it doesn't bring over what was saved in Safari.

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
  // The same test the CSS makes for the Home Screen app
  return iPhoneOrIPad && !matchMedia('(display-mode: standalone)').matches;
}
