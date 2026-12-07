/**
 * Smooth scrolling for the careers pages.
 * - Every wheel and trackpad movement moves a target; the page eases toward it, frame-rate independent.
 *   All of them go through the glide: mixing native and eased steps made the page snap back and stutter.
 * - Scrollbar drags, keys and find-in-page move the page natively; the glide notices and lets go.
 * - Nothing is hijacked on touch screens, for reduced motion, inside boxes that scroll on their own,
 *   or while a dialog has locked the page (lib/scrollLock).
 * Jumps to a section (nav links, team chips) ease there the same way.
 */

/** How quickly the page closes the gap to its target: the share covered per 1/60 s frame. */
const EASE = 0.12;

interface Scroller { scrollTo: (y: number) => void; jump: (y: number) => void }
let active: Scroller | null = null;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
const clamp = (y: number) => Math.min(maxScroll(), Math.max(0, y));
const locked = () => document.body.style.overflow === 'hidden';

/** True when the wheel is over something that scrolls on its own (a textarea, a list, a menu). */
function insideScrollable(start: EventTarget | null, dy: number): boolean {
  let el = start instanceof Element ? start : null;
  while (el && el !== document.body && el !== document.documentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
      // Only while it can still move that way; at its end the page takes over.
      const atEnd = dy > 0 ? el.scrollTop + el.clientHeight >= el.scrollHeight - 1 : el.scrollTop <= 0;
      if (!atEnd) return true;
    }
    el = el.parentElement;
  }
  return false;
}

/** Starts smooth scrolling; returns a function that stops it. Does nothing where the browser's own is better. */
export function startSmoothScroll(): () => void {
  if (reducedMotion() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return () => {};

  let target = window.scrollY, y = target, set = target, raf = 0, last = 0;

  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  const frame = (now: number) => {
    // The page moved without us (scrollbar drag, keys, find-in-page): follow it instead of fighting.
    if (Math.abs(window.scrollY - set) > 2) { target = y = set = window.scrollY; raf = 0; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    y += (target - y) * (1 - Math.pow(1 - EASE, dt * 60));
    if (Math.abs(target - y) < 0.5) { y = target; raf = 0; } else raf = requestAnimationFrame(frame);
    window.scrollTo(0, y);
    set = window.scrollY;
  };
  const run = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  const onWheel = (e: WheelEvent) => {
    if (e.defaultPrevented || e.ctrlKey || locked() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (insideScrollable(e.target, dy)) return;
    e.preventDefault();
    if (!raf) target = y = set = window.scrollY;
    target = clamp(target + dy);
    run();
  };

  window.addEventListener('wheel', onWheel, { passive: false });
  active = {
    scrollTo: (to) => { if (!raf) target = y = set = window.scrollY; target = clamp(to); run(); },
    jump: (to) => { stop(); target = y = clamp(to); window.scrollTo(0, y); set = window.scrollY; },
  };
  return () => { stop(); active = null; window.removeEventListener('wheel', onWheel); };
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
