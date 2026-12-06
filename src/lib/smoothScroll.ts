/**
 * Smooth scrolling for the careers pages.
 * - The mouse wheel glides: each notch moves a target and the page eases toward it.
 * - Jumps to a section (nav links, team chips) ease to it the same way.
 * Touch screens, people who prefer reduced motion, scrollable boxes inside the page and pinch-zoom
 * keep the browser's own behaviour. Keyboard and scrollbar scrolling stay native; the target
 * re-syncs to wherever the page actually is.
 */

/** How quickly the page closes the gap to its target: the share covered per 1/60 s frame. */
const EASE = 0.13;

interface Scroller { scrollTo: (y: number) => void; jump: (y: number) => void }
let active: Scroller | null = null;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
const clamp = (y: number) => Math.min(maxScroll(), Math.max(0, y));

/** True when the wheel is over something that scrolls on its own (a textarea, a list, a dialog). */
function insideScrollable(start: EventTarget | null): boolean {
  let el = start instanceof Element ? start : null;
  while (el && el !== document.body && el !== document.documentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return true;
    el = el.parentElement;
  }
  return false;
}

/** Starts smooth scrolling; returns a function that stops it. Does nothing where the browser's own is better. */
export function startSmoothScroll(): () => void {
  if (reducedMotion() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return () => {};

  let target = window.scrollY, y = window.scrollY, raf = 0, last = 0;

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // Frame-rate independent easing: the same glide on 60 Hz and 144 Hz screens.
    y += (target - y) * (1 - Math.pow(1 - EASE, dt * 60));
    if (Math.abs(target - y) < 0.4) { y = target; raf = 0; } else raf = requestAnimationFrame(frame);
    window.scrollTo({ top: y, behavior: 'instant' });
  };
  const run = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  const onWheel = (e: WheelEvent) => {
    // A dialog has locked the page (lib/scrollLock): the page behind it must not move.
    if (document.body.style.overflow === 'hidden') return;
    // Small pixel steps come from trackpads, which are smooth already: easing them only adds lag.
    if (e.deltaMode === 0 && Math.abs(e.deltaY) < 40) return;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || insideScrollable(e.target)) return;
    const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1;
    e.preventDefault();
    target = clamp(target + e.deltaY * unit);
    run();
  };
  // Keyboard, scrollbar drag and anchor jumps move the page natively: follow them while we are idle.
  const onScroll = () => { if (!raf) { target = y = window.scrollY; } };

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('scroll', onScroll, { passive: true });
  active = {
    scrollTo: (to) => { target = clamp(to); run(); },
    jump: (to) => { cancelAnimationFrame(raf); raf = 0; target = y = clamp(to); window.scrollTo({ top: y, behavior: 'instant' }); },
  };
  return () => {
    cancelAnimationFrame(raf); raf = 0; active = null;
    window.removeEventListener('wheel', onWheel); window.removeEventListener('scroll', onScroll);
  };
}

/** Scrolls to the element with this id, easing there (below the sticky header, via its scroll-margin-top). */
export function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  if (active) {
    const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    active.scrollTo(el.getBoundingClientRect().top + window.scrollY - margin);
  } else {
    el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
  }
}

/** Jumps straight to the top, for a new page. */
export function scrollToTop() {
  if (active) active.jump(0); else window.scrollTo(0, 0);
}
