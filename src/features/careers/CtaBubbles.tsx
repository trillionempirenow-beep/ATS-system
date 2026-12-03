import { useEffect, useRef } from 'react';
import s from './Home.module.css';

/**
 * Bubbles for the closing call to action: [x %, y %, size px, depth, phone].
 * They sit in the open space, away from the heading on the left and the buttons on the right.
 * Depth (0-1) sets how much a bubble shifts with the mouse; `phone` keeps it on small screens.
 */
const BUBBLES: Array<[number, number, number, number, boolean]> = [
  [100, 0, 200, 0.15, true], [0, 100, 120, 0.2, true],
  [66, 18, 34, 0.7, false], [78, 84, 18, 1, false], [95, 88, 54, 0.5, true],
];
/** How far from the cursor a bubble feels the push, in px, on top of its own radius. */
const REACH = 130;

interface Bubble { el: HTMLElement; size: number; depth: number; phase: number; period: number; ox: number; oy: number; vx: number; vy: number }

/**
 * Orange bubbles that float, get pushed away from the mouse and spring back, and shift a little with
 * the cursor for depth. Driven directly on the DOM so React does not re-render every frame; it runs
 * only while the block is on screen, skips the mouse on touch screens and holds still for reduced motion.
 */
export function CtaBubbles() {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = ref.current;
    const panel = root?.parentElement;
    if (!root || !panel) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    let bubbles: Bubble[] = [];
    const build = () => {
      root.replaceChildren();
      const phone = panel.clientWidth < 640;
      bubbles = BUBBLES.filter(([, , , , onPhone]) => !phone || onPhone).map(([x, y, size, depth], i) => {
        const d = phone ? Math.round(size * 0.55) : size;
        const el = document.createElement('i');
        Object.assign(el.style, { left: `${x}%`, top: `${y}%`, width: `${d}px`, height: `${d}px`, margin: `${-d / 2}px 0 0 ${-d / 2}px` });
        root.append(el);
        return { el, size: d, depth, phase: i * 1.7, period: 5 + (i % 5) * 0.9, ox: 0, oy: 0, vx: 0, vy: 0 };
      });
    };
    build();

    let pointer: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => { const r = panel.getBoundingClientRect(); pointer = { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const onLeave = () => { pointer = null; };
    if (finePointer && !reduce) { panel.addEventListener('pointermove', onMove); panel.addEventListener('pointerleave', onLeave); }

    let raf = 0, visible = false, last = performance.now(), t = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      const W = panel.clientWidth, H = panel.clientHeight;
      for (const b of bubbles) {
        const bx = (parseFloat(b.el.style.left) / 100) * W, by = (parseFloat(b.el.style.top) / 100) * H;
        let tx = 0, ty = 0;
        if (pointer) {
          // Parallax: deeper bubbles follow the cursor a little.
          tx += (pointer.x - W / 2) * b.depth * 0.03; ty += (pointer.y - H / 2) * b.depth * 0.03;
          // Push away from the cursor, strongest up close.
          const dx = bx + b.ox - pointer.x, dy = by + b.oy - pointer.y;
          const dist = Math.hypot(dx, dy) || 1, reach = REACH + b.size / 2;
          if (dist < reach) { const k = (1 - dist / reach) ** 2 * 70; tx += (dx / dist) * k; ty += (dy / dist) * k; }
        }
        // Spring toward the target, so bubbles ease back when the cursor leaves.
        b.vx = (b.vx + (tx - b.ox) * 0.08) * 0.82; b.vy = (b.vy + (ty - b.oy) * 0.08) * 0.82;
        b.ox += b.vx; b.oy += b.vy;
        const float = Math.sin((t / b.period) * Math.PI * 2 + b.phase) * (6 + b.depth * 8);
        b.el.style.transform = `translate3d(${b.ox}px, ${b.oy + float}px, 0)`;
      }
      if (visible) raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting) && !reduce;
      cancelAnimationFrame(raf);
      if (visible) { last = performance.now(); raf = requestAnimationFrame(frame); }
    });
    io.observe(panel);
    const onResize = () => build();
    window.addEventListener('resize', onResize);

    return () => {
      io.disconnect(); cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      panel.removeEventListener('pointermove', onMove); panel.removeEventListener('pointerleave', onLeave);
      root.replaceChildren();
    };
  }, []);

  return <span ref={ref} className={s.bubbles} aria-hidden />;
}
