// Phones only: gives the graphics memory back when the player leaves the page.
// A browser keeps a page that was left whole, so that "Back" is quick (back/forward store). For this game that is several hundred MB, and whoever opens the game again in the same tab has it twice.
//  * pagehide with persisted = true: the page is being left and will be kept. First everything is saved, then the graphics context is dropped.
//  * Coming back to such a page loads the game again. A race that was under way is gone; results, best times and settings are written at the moment they arise, not here.
//  * Another tab, another app or the lock screen only hide the page: visibilitychange comes there, and nothing is dropped. A pagehide of a page that is hidden already is no leaving either: whoever leaves sees the page (Chrome and WebKit both send pagehide first and hide the page after it).
/** before: saves and marks the start as finished; an error in it does not stop the rest */
export function away(renderer, before) {
  let left = false; const again = () => { if (left) location.reload(); };
  addEventListener('pagehide', e => {
    if (!e.persisted || document.hidden || left) return; left = true;
    try { before(); } catch (x) { console.warn('[away]', x); }
    renderer.setAnimationLoop(null); renderer.getContext().getExtension('WEBGL_lose_context')?.loseContext();
  });
  addEventListener('pageshow', e => { if (e.persisted) again(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); }); // should a browser show the page again without a pageshow: never a dead picture
}
