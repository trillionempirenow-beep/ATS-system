/**
 * Page scroll lock shared by everything that covers the page (dialogs, drawers, the call stage).
 *
 * Each holder takes the lock and gets back its own release. Scrolling stays locked while
 * anyone holds it and comes back when the last holder lets go, whatever order they close in.
 * (Saving and restoring body.style.overflow per holder breaks when two close together, e.g. the
 * "End the meeting?" dialog and the call stage unmounting at once: the page stayed locked.)
 */
let holders = 0;
let saved = '';

export function lockScroll(opts: { keepGutter?: boolean } = {}): () => void {
  if (holders === 0) {
    saved = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Layout shift: keep the scrollbar's space while locked, so the page behind a dialog does not jump sideways.
    // A full-screen layer (the call) covers the page and opts out, or the gutter would show beside it.
    if (opts.keepGutter !== false) document.documentElement.style.scrollbarGutter = 'stable';
  }
  holders++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders = Math.max(0, holders - 1);
    if (holders === 0) { document.body.style.overflow = saved; document.documentElement.style.scrollbarGutter = ''; }
  };
}
