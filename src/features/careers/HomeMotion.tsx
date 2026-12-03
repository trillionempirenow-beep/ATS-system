import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react';
import { cx } from '@/lib/cx';
import s from './Home.module.css';

const EASE_OUT = 'cubic-bezier(.23, 1, .32, 1)';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True once the element has scrolled into view (and from then on). */
function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setInView(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);
  return [ref, inView] as const;
}

/** Fades and rises into place when scrolled into view; `order` staggers siblings 60 ms apart. */
export function Reveal({ as: Tag = 'div', order = 0, className, children, ...rest }: { as?: ElementType; order?: number; className?: string; children: ReactNode; id?: string; 'aria-live'?: 'polite' }) {
  const [ref, inView] = useInView<HTMLElement>();
  return (
    <Tag ref={ref} className={cx(s.reveal, inView && s.in, className)} style={{ '--i': order } as CSSProperties} {...rest}>
      {children}
    </Tag>
  );
}

/** A heading whose words arrive one after another, 45 ms apart. */
export function SplitHeading({ as: Tag = 'h2', text, className, id }: { as?: ElementType; text: string; className?: string; id?: string }) {
  const [ref, inView] = useInView<HTMLElement>();
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <Tag ref={ref} id={id} className={cx(className, inView && s.in)} aria-label={text}>
      {words.map((w, i) => (
        <span key={`${i}-${w}`} aria-hidden>
          <span className={s.word} style={{ transitionDelay: `${i * 45}ms` }}>{w}</span>{i < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </Tag>
  );
}

/** A number that rolls up or down to its new value instead of swapping. */
export function RollingNumber({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  useLayoutEffect(() => {
    const el = ref.current;
    const old = prev.current;
    prev.current = value;
    if (!el || old === value) return;
    const current = el.lastElementChild;
    const next = document.createElement('span');
    next.textContent = String(value);
    el.append(next);
    if (!current) return;
    if (reducedMotion()) { current.remove(); return; }
    const dir = value > old ? 1 : -1;
    next.animate([{ transform: `translateY(${dir * 100}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: EASE_OUT });
    current.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-dir * 100}%)`, opacity: 0 }], { duration: 260, easing: EASE_OUT, fill: 'forwards' })
      .onfinish = () => current.remove();
  }, [value]);
  // The digits are managed by the effect above; React only renders the first value.
  const [initial] = useState(value);
  return <span ref={ref} className={s.roll}><span>{initial}</span></span>;
}
