/**
 * The status bar's color while the large view is open, on phones that
 * paint it with the page's theme-color (see index.html): iPhones with
 * iOS 15 to 18, and Android. iOS 26 and later ignore theme-color and take
 * the bar's color from the view's strip at the top (see .view-strip in
 * App.css), which darkens with the page as the view opens. This gives
 * theme-color the same color, at the same moments, so the bar darkens
 * with the page there too.
 */

/** How dark the page gets under the view: the 85% black in LargeView.css and App.css */
const DIMMED = 0.85;

/**
 * The color of the view's strip at the top (see .view-strip in App.css),
 * as #rrggbb: the page's color (#rrggbb), under the view's dimming (0 to
 * 1) and its darkening as the card zooms in (0 to 1, --zoom-fade, see
 * LargeView.css)
 */
export function statusBarColor(page: string, dimming: number, zoomFade: number): string {
  const kept = (1 - DIMMED * dimming) * (1 - zoomFade);
  const channels = [1, 3, 5].map((start) => {
    const value = Math.round(parseInt(page.slice(start, start + 2), 16) * kept);
    return value.toString(16).padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

/**
 * Keeps theme-color with the view's dimming while the view is open. The
 * dimming is html's --dimming and the dialog's --zoom-fade, which the CSS
 * fades with the view (see LargeView.css). A fade sends no event, but
 * every one starts with a change to the dialog's classes or style
 * (.arrived, .leaving, .closing, --zoom-fade from LargeCard.tsx). So this
 * watches those, then follows frame by frame until the numbers have held
 * still for a few frames. Never on a timer, which can run out unseen
 * while an iPhone turns (it may draw no frames meanwhile). Returns the
 * function that stops it and puts the page's own colors back.
 */
export function followStatusBar(dialog: HTMLElement): () => void {
  const root = document.documentElement;
  const tags = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  // Both tags, light and dark, are given the same color while the view
  // is open: it comes from the page's color as the phone shows it now
  const own = tags.map((tag) => tag.content);
  let frame = 0;
  let last = '';
  let still = 0;

  const follow = () => {
    const style = getComputedStyle(root);
    const page = style.getPropertyValue('--page').trim();
    const dimming = parseFloat(style.getPropertyValue('--dimming'));
    const zoomFade = parseFloat(dialog.style.getPropertyValue('--zoom-fade')) || 0;
    // The numbers themselves, not the color: at the start of a fade,
    // they change too little to change the color for a frame or two
    const now = `${page} ${dimming} ${zoomFade}`;
    still = now === last ? still + 1 : 0;
    last = now;
    const color = statusBarColor(page, dimming, zoomFade);
    for (const tag of tags) if (tag.content !== color) tag.content = color;
    frame = still < 3 ? requestAnimationFrame(follow) : 0;
  };
  const start = () => {
    still = 0;
    if (frame === 0) frame = requestAnimationFrame(follow);
  };

  const watcher = new MutationObserver(start);
  watcher.observe(dialog, { attributes: true, attributeFilter: ['class', 'style', 'open'] });
  start();
  return () => {
    watcher.disconnect();
    cancelAnimationFrame(frame);
    tags.forEach((tag, i) => {
      tag.content = own[i];
    });
  };
}
