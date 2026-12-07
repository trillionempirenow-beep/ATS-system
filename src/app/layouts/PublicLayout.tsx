import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { PublicConfigDto } from '@shared/api/public';
import { BrandLockup } from '@/components/brand/BrandLockup';
import { ButtonLink, IconButton } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { cx } from '@/lib/cx';
import { scrollToId, scrollToTop, startSmoothScroll } from '@/lib/smoothScroll';
import { useAuth } from '../providers/AuthProvider';
import { useTheme } from '../providers/ThemeProvider';
import { useLegacyLook } from './useLegacyLook';
import s from './PublicLayout.module.css';

export function usePublicConfig() {
  return useQuery({ queryKey: ['public', 'config'], queryFn: () => api.get<PublicConfigDto>('/public/config'), staleTime: 5 * 60_000 });
}

const LINKS = [
  { to: '/jobs', label: 'Find roles' },
  { to: '/#how', label: 'How it works' },
  { to: '/status', label: 'Check status' },
  { to: '/refer', label: 'Refer someone' },
];

export function PublicLayout() {
  useLegacyLook();
  const { theme, toggle } = useTheme();
  const { user } = useAuth();
  const config = usePublicConfig();
  const company = config.data?.companyName ?? 'Strtm';
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const home = location.pathname === '/';
  // Every careers page sits on the same faint dot grid; the home page draws its own.
  const dotted = !home;
  // The header turns to frosted glass once the page has scrolled, so content passes visibly behind it.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => { setOpen(false); }, [location.pathname, location.hash]);
  // Mouse-wheel and trackpad scrolling glide on every careers page.
  useEffect(() => startSmoothScroll(), []);
  useEffect(() => {
    if (location.hash) scrollToId(location.hash.slice(1));
    else scrollToTop();
  }, [location.pathname, location.hash]);

  const hub = user ? (user.role === 'super_admin' ? '/app/admin/admins' : user.role === 'employee' ? '/app/attendance' : '/app') : '/login';
  const links = LINKS.map((l) => (
    <NavLink key={l.to} to={l.to} className={({ isActive }) => cx(s.link, isActive && !l.to.includes('#') && s.linkActive)}>{l.label}</NavLink>
  ));

  return (
    <div className={cx(s.page, home && s.pageHome, dotted && s.pageDots)}>
      <a href="#main" className="skip-link">Skip to content</a>
      <header className={cx(s.header, scrolled && s.glass)}>
        <Link to="/" className={s.logo} aria-label={`${company} careers home`}>
          <BrandLockup size={44} />
        </Link>
        <nav className={s.nav} aria-label="Careers">
          {links}
          <span className={s.spacer} />
          <IconButton icon={theme === 'dark' ? 'sun' : 'moon'} label="Toggle color theme" size={40} onClick={toggle} />
          <ButtonLink variant="secondary" icon="public" to={hub}>{user ? 'Open workspace' : 'Recruiter hub'}</ButtonLink>
        </nav>
        <div className={s.menuBtn} style={{ gap: 4 }}>
          <IconButton icon={theme === 'dark' ? 'sun' : 'moon'} label="Toggle color theme" size={40} onClick={toggle} />
          <IconButton icon={open ? 'close' : 'menu'} label={open ? 'Close menu' : 'Open menu'} size={40} onClick={() => setOpen((v) => !v)} aria-expanded={open} />
        </div>
      </header>
      {/* Always rendered so opening and closing animate, and a second tap reverses it mid-way. */}
      <nav className={cx(s.mobileNav, open && s.mobileNavOpen)} aria-label="Careers" aria-hidden={!open}>
        {links}
        <Link to={hub} className={s.link}>{user ? 'Open workspace' : 'Recruiter hub'}</Link>
      </nav>
      <main id="main" className={cx(s.main, home && s.mainFull)}>
        <Outlet />
      </main>
      <footer className={s.footer}>
        <div className={s.footerInner}>
          <div className={s.footerBrand}>
            <div className={s.logo}><BrandLockup size={38} /></div>
            <p className={s.footerText}>Small teams, big ownership. Interviews run inside {company}, and you can track every application.</p>
          </div>
          <div className={s.footerCols}>
            <div className={s.footerCol}>
              <strong>Candidates</strong>
              <Link to="/jobs">Open roles</Link>
              <Link to="/status">Check status</Link>
              <Link to="/refer">Refer someone</Link>
            </div>
            <div className={s.footerCol}>
              <strong>Company</strong>
              <Link to="/#how">How it works</Link>
              <Link to={hub}>Recruiter hub</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
