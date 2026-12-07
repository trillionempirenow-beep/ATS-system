import { useEffect, useRef } from 'react';
import s from './Home.module.css';

const STAGES = ['Applied', 'Screening', 'Interview', 'Offer', 'Hired'];
const HIRED = STAGES.length - 1;
const INITIALS = ['JW', 'MC', 'PN', 'LF', 'AM', 'RK', 'SB', 'TG'];
const FALLBACK_LABELS = ['Designer', 'Engineer', 'Support', 'Marketing'];
/** Seconds to travel from one stage to the next. */
const TRAVEL = 1.1;
/** Seconds a new applicant takes to appear at Applied. */
const ENTER = 0.45;
/** Seconds a card takes to leave the track. */
const EXIT = 0.7;
/** Seconds the trail behind a card takes to fade once it arrives. */
const TRAIL_FADE = 0.7;
/** Seconds of the small bounce when someone is hired. */
const POP = 0.4;

const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

interface Trail { el: HTMLDivElement; from: number; to: number; fade: number }
interface Card {
  el: HTMLDivElement; w: number; h: number;
  /** The stage the card is at. */
  k: number; moving: boolean; p: number; wait: number; age: number;
  leave: number; rejected: boolean; drop: number; pop: number;
  trail: Trail | null;
}

/**
 * Decorative hiring pipeline for the careers hero: applicants move Applied -> Hired.
 * - New applicants fade up into place at Applied.
 * - One applicant per stage, so cards never overlap; a waiting card is tethered to its stage,
 *   whose dot glows while it is occupied.
 * - Moving cards ease in and out, lift along a small arc and grow slightly with a deeper shadow,
 *   drawing a trail along the track that fades once they arrive.
 * - Hires bounce and rise away in green; others turn grey and drop away at Screening or Interview.
 * It is already mid-flow on first paint and stays still for people who prefer reduced motion.
 * The DOM is driven directly: React would re-render up to 60 times a second otherwise.
 */
export function HiringPipeline({ labels }: { labels: string[] }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const names = labels.length ? labels : FALLBACK_LABELS;
  const key = names.join('|');

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const track = document.createElement('div');
    track.className = s.track!;
    root.append(track);
    const stageEls = STAGES.map((name, i) => {
      const el = document.createElement('div');
      el.className = i === HIRED ? `${s.stage} ${s.stageHired}` : s.stage!;
      const dot = document.createElement('span'); dot.className = s.dot!;
      const label = document.createElement('span'); label.className = s.stageName!; label.textContent = name;
      el.append(dot, label); root.append(el);
      return el;
    });

    let W = 0, trackY = 0, compact = false, nodes: number[] = [];
    const cards: Card[] = [];
    const fading: Trail[] = [];
    let who = 0, spawnIn = 0;

    const layout = () => {
      const r = root.getBoundingClientRect();
      W = r.width; trackY = r.height * 0.6; compact = W < 760;
      root.classList.toggle(s.compact!, compact);
      nodes = STAGES.map((_, i) => W * (0.1 + 0.2 * i));
      Object.assign(track.style, { left: `${nodes[0]}px`, width: `${nodes[HIRED]! - nodes[0]!}px`, top: `${trackY}px` });
      stageEls.forEach((el, i) => { el.style.left = `${nodes[i]}px`; el.style.top = `${trackY}px`; });
      cards.forEach((c) => { c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; });
    };
    const holds = (c: Card) => (c.moving ? c.k + 1 : c.k);
    const free = (k: number, me?: Card) => !cards.some((o) => o !== me && !o.leave && holds(o) === k);
    const ping = (i: number) => {
      const el = stageEls[i]!;
      el.classList.remove(s.ping!); void el.offsetWidth; el.classList.add(s.ping!);
    };

    const spawn = () => {
      const el = document.createElement('div');
      el.className = s.cand!;
      const av = document.createElement('span'); av.className = s.cav!; av.textContent = INITIALS[who % INITIALS.length]!;
      const role = document.createElement('span'); role.className = s.crole!; role.textContent = names[who % names.length]!;
      who += 1;
      el.append(av, role); root.append(el);
      const r = Math.random();
      cards.push({ el, w: el.offsetWidth, h: el.offsetHeight, k: 0, moving: false, p: 0, wait: ENTER + 0.5 + Math.random() * 0.5, age: 0, leave: 0, rejected: false, drop: r < 0.18 ? 1 : r < 0.32 ? 2 : -1, pop: -1, trail: null });
      ping(0);
    };

    const startMove = (c: Card) => {
      c.moving = true; c.p = 0;
      const el = document.createElement('div');
      el.className = c.k + 1 === HIRED ? `${s.trail} ${s.trailHired}` : s.trail!;
      root.insertBefore(el, track.nextSibling);
      c.trail = { el, from: c.k, to: c.k + 1, fade: 0 };
    };

    const step = (dt: number) => {
      spawnIn -= dt;
      // A new applicant appears only when Applied is free and the previous one is well on its way out.
      const applyClear = !cards.some((o) => !o.leave && o.k === 0 && o.moving && o.p < 0.5);
      if (spawnIn <= 0 && free(0) && applyClear) { spawn(); spawnIn = 0.6; }
      for (const c of cards) {
        c.age += dt;
        if (c.pop >= 0) c.pop += dt;
        if (c.leave) { c.leave += dt; continue; }
        if (c.moving) {
          c.p += dt / TRAVEL;
          if (c.p >= 1) {
            c.k += 1; c.moving = false; c.p = 0; ping(c.k);
            if (c.trail) { fading.push(c.trail); c.trail = null; }
            c.wait = c.k === HIRED ? 1.3 : 0.6 + Math.random() * 0.6;
            if (c.k === HIRED) { c.el.classList.add(s.candHired!); c.pop = 0; }
          }
          continue;
        }
        if (c.wait > 0) { c.wait -= dt; continue; }
        if (c.k === c.drop) { c.leave = 0.001; c.rejected = true; c.el.classList.add(s.candOut!); continue; }
        if (c.k === HIRED) { c.leave = 0.001; continue; }
        if (free(c.k + 1, c)) startMove(c);
      }
      for (let i = fading.length - 1; i >= 0; i--) {
        fading[i]!.fade += dt;
        if (fading[i]!.fade > TRAIL_FADE) { fading[i]!.el.remove(); fading.splice(i, 1); }
      }
      for (let i = cards.length - 1; i >= 0; i--) if (cards[i]!.leave > EXIT) { cards[i]!.el.remove(); cards.splice(i, 1); }
    };

    const drawTrail = (t: Trail, x: number, alpha: number) => {
      const from = nodes[t.from]!;
      t.el.style.left = `${from}px`; t.el.style.top = `${trackY}px`;
      t.el.style.width = `${Math.max(0, x - from)}px`; t.el.style.opacity = String(alpha);
    };

    const draw = () => {
      const lift = compact ? 34 : 40;
      // A stage glows while someone waits at it.
      stageEls.forEach((el, i) => el.classList.toggle(s.occupied!, cards.some((c) => !c.leave && !c.moving && c.k === i)));
      for (const t of fading) drawTrail(t, nodes[t.to]!, 1 - easeOut(Math.min(1, t.fade / TRAIL_FADE)));
      for (const c of cards) {
        let x = nodes[c.k]!, y = trackY - lift, scale = 1, alpha = 1;
        if (c.age < ENTER) {
          // Enter: fade up into place.
          const e = easeOut(c.age / ENTER);
          alpha = e; y += (1 - e) * 14; scale = 0.92 + 0.08 * e;
        }
        if (c.moving) {
          const arc = Math.sin(Math.PI * c.p);
          x = nodes[c.k]! + (nodes[c.k + 1]! - nodes[c.k]!) * easeInOut(c.p);
          y -= arc * 12; scale = 1 + arc * 0.06;
          if (c.trail) drawTrail(c.trail, x, 1);
        }
        if (c.pop >= 0 && c.pop < POP) scale *= 1 + Math.sin(Math.PI * (c.pop / POP)) * 0.1;
        if (c.leave) {
          // Leave along an arc: hires rise away, everyone else drops away.
          const k = easeOut(Math.min(1, c.leave / EXIT));
          x += k * 40; y += c.rejected ? k * k * 36 : -(2 * k - k * k) * 36; alpha = 1 - k;
        }
        c.el.classList.toggle(s.air!, c.moving);
        c.el.classList.toggle(s.tethered!, !c.moving && !c.leave && c.age >= ENTER);
        c.el.style.opacity = String(alpha);
        c.el.style.transform = `translate3d(${x - c.w / 2}px, ${y - c.h / 2}px, 0) scale(${scale})`;
      }
    };

    layout();
    // Start mid-flow, so applicants are already moving when the page opens.
    for (let i = 0; i < 26 * 30; i++) step(1 / 30);
    stageEls.forEach((el) => el.classList.remove(s.ping!));
    draw();
    const onResize = () => { layout(); draw(); };
    window.addEventListener('resize', onResize);

    let raf = 0;
    // Runs only while on screen: off screen it would compete with scrolling for every frame.
    let visible = true;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!document.hidden) { step(dt); draw(); }
      raf = visible ? requestAnimationFrame(frame) : 0;
    };
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      if (visible && !raf && !reduce) { last = performance.now(); raf = requestAnimationFrame(frame); }
    });
    if (!reduce) { io.observe(root); raf = requestAnimationFrame(frame); }
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      root.replaceChildren();
    };
    // names is derived from key; restart only when the labels really change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div ref={rootRef} className={s.flow} aria-hidden />;
}
