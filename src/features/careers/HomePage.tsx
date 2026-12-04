import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { PublicJobCardDto } from '@shared/api/public';
import { EMPLOYMENT_TYPE_LABELS } from '@shared/domain/jobs';
import { Icon } from '@/components/icon/Icon';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { usePublicConfig } from '@/app/layouts/PublicLayout';
import { scrollToId } from '@/lib/smoothScroll';
import { cx } from '@/lib/cx';
import { usePublicJobs } from './api';
import { CtaBubbles } from './CtaBubbles';
import { HiringPipeline } from './HiringPipeline';
import { Reveal, RollingNumber, SplitHeading } from './HomeMotion';
import s from './Home.module.css';

/** How many roles the home page lists before pointing to the full roles page. */
const LIST_LIMIT = 8;
const OTHER = 'Other';

/** The three steps of "How it works": the step, a short fact, then one plain sentence. */
const HOW: Array<[string, string, string]> = [
  ['Apply', 'No account needed', 'One short form and your CV. It takes a few minutes.'],
  ['Interview', 'Nothing to install', 'Open the link from your email and meet the team in your browser.'],
  ['Hear back', 'A reason either way', 'Every application gets a decision. If it is a no, we tell you why.'],
];

const teamOf = (j: PublicJobCardDto) => j.department || OTHER;

function RoleRow({ job }: { job: PublicJobCardDto }) {
  return (
    <Link to={`/jobs/${job.slug}`} viewTransition className={s.role}>
      <div>
        <strong className={s.roleTitle} style={{ viewTransitionName: `job-${job.slug}` }}>{job.title}</strong>
        {job.isUrgent ? <span className={s.urgent}>Urgent</span> : null}
        <div className={s.meta}>
          <span>{teamOf(job)}</span>
          <span>{job.location || 'Location flexible'}</span>
          <span>{EMPLOYMENT_TYPE_LABELS[job.employmentType]}</span>
          {job.full ? <span className={s.urgent}>Full</span> : job.spotsRemaining !== null && job.spotsRemaining <= 5 ? <span>{job.spotsRemaining} spots left</span> : null}
        </div>
      </div>
      <span className={s.skills}>{job.tags.slice(0, 3).join(', ')}</span>
      <Icon name="arrowr" size={18} className={s.arr} />
    </Link>
  );
}

export function HomePage() {
  const config = usePublicConfig();
  const jobs = usePublicJobs({});
  const company = config.data?.companyName ?? 'Strtm';
  useEffect(() => { document.title = `Careers · ${company}`; }, [company]);

  // Headings carry no full stop, including an admin-written headline that ends in one.
  const headline = (config.data?.careersHeadline || 'Do the best work of your career').replace(/\.\s*$/, '');
  const accepting = config.data?.acceptingApplications ?? true;
  const all = useMemo(() => jobs.data?.jobs ?? [], [jobs.data]);

  const teams = useMemo(() => {
    const counts = new Map<string, number>();
    for (const j of all) counts.set(teamOf(j), (counts.get(teamOf(j)) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [all]);

  const [team, setTeam] = useState('');
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((j) => (!team || teamOf(j) === team)
      && (!q || [j.title, j.department, j.location, ...j.tags].join(' ').toLowerCase().includes(q)));
  }, [all, team, query]);

  const showTeam = (name: string) => {
    setTeam(name); setQuery('');
    scrollToId('roles');
  };

  return (
    <div className={s.home}>
      <section className={s.hero} aria-labelledby="hero-title">
        <SplitHeading as="h1" id="hero-title" text={headline} className={s.h1} />
        <Reveal as="p" className={s.sub}>Apply in minutes, then follow your application all the way to an offer.</Reveal>
        <Reveal order={1} className={s.actions}>
          <Link to="/jobs" className={cx(s.btn, s.primary)}>Explore open roles <Icon name="arrowr" size={16} className={s.arr} /></Link>
          <a href="#how" className={cx(s.btn, s.secondary)}>How it works</a>
        </Reveal>

        <HiringPipeline labels={teams.map(([name]) => name).filter((n) => n !== OTHER)} />

        {/* The row keeps its height while loading, so the hero does not jump. */}
        <Reveal order={2} className={s.teams}>
          {teams.length ? (
            <>
              <span className={s.muted}>Hiring now in</span>
              {teams.map(([name, n]) => (
                <button key={name} type="button" className={s.team} onClick={() => showTeam(name)}>{name} <span className={s.muted}>{n}</span></button>
              ))}
            </>
          ) : null}
        </Reveal>
      </section>

      <section id="how" className={s.section} aria-labelledby="how-title">
        <div className={s.wrap}>
          <SplitHeading id="how-title" text="How it works" className={s.h2} />
          {/* A line runs through the steps as the section scrolls in; each step lights up as it is reached. */}
          <Reveal className={s.journey}>
            <span className={s.jLine} aria-hidden><i /></span>
            {HOW.map(([title, fact, text], i) => (
              <div key={title} className={s.jStep} style={{ '--d': `${i * 550}ms`, '--n': i } as CSSProperties}>
                <span className={s.jDot} aria-hidden />
                <h3 className={s.jTitle}>{title}</h3>
                <p className={s.jFact}>{fact}</p>
                <p className={s.jText}>{text}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <section className={s.section} aria-labelledby="status-title">
        <div className={cx(s.wrap, s.status)}>
          <div>
            <SplitHeading id="status-title" text="Always know where you stand" className={s.h2} />
            <Reveal as="p" className={s.lead}>Your own status page shows each step as it happens. We email you when it changes.</Reveal>
          </div>
          <Reveal order={1} className={s.panel}>
            <p className={s.muted}>Example status page</p>
            <p className={s.panelRole}>Product Designer</p>
            <div className={s.steps} aria-label="Applied and Screening done, Interview in progress">
              <div className={s.bar}><i /></div>
              {['Applied', 'Screening', 'Interview', 'Offer', 'Hired'].map((name, i) => (
                <div key={name} className={cx(s.step, i < 2 && s.done, i === 2 && s.now)}><b />{name}</div>
              ))}
            </div>
            <div className={s.next}>
              <div><p className={s.muted}>Already applied?</p><p className={s.strong}>Your link is in your confirmation email</p></div>
              <Link to="/status" className={cx(s.btn, s.primary)}>Check my status</Link>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="roles" className={s.section} aria-labelledby="roles-title">
        <div className={s.wrap}>
          <div className={s.rolesTop}>
            <SplitHeading id="roles-title" text="Open roles" className={s.h2} />
            {all.length ? (
              <Reveal as="label" order={1} className={s.search}>
                <Icon name="search" size={18} />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by role, skill or city" aria-label="Search roles" autoComplete="off" spellCheck={false} />
              </Reveal>
            ) : null}
          </div>

          {jobs.isLoading ? <div className={s.list}>{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={64} radius={10} />)}</div> : null}
          {jobs.isError ? <ErrorState onRetry={() => void jobs.refetch()} /> : null}
          {jobs.data && all.length === 0 ? (
            <EmptyState icon="briefcase" title="No open roles right now" text="New roles appear here as soon as the team publishes them." />
          ) : null}

          {all.length ? (
            <>
              {teams.length > 1 ? (
                <Reveal order={2}>
                  <div className={s.filters} role="group" aria-label="Filter by team">
                    <button type="button" aria-pressed={!team} className={cx(!team && s.on)} onClick={() => setTeam('')}>All<span className={s.muted}>{all.length}</span></button>
                    {teams.map(([name, n]) => (
                      <button key={name} type="button" aria-pressed={team === name} className={cx(team === name && s.on)} onClick={() => setTeam(name)}>{name}<span className={s.muted}>{n}</span></button>
                    ))}
                  </div>
                </Reveal>
              ) : null}
              <Reveal as="p" order={3} className={s.count} aria-live="polite"><RollingNumber value={filtered.length} /> {filtered.length === 1 ? 'role' : 'roles'}</Reveal>
              {/* Each role rises in as it scrolls into view, 60 ms after the one above it. */}
              <div className={s.list}>{filtered.slice(0, LIST_LIMIT).map((j, i) => <Reveal key={j.id} order={Math.min(i, 5)}><RoleRow job={j} /></Reveal>)}</div>
              {filtered.length === 0 ? <p className={cx(s.muted, s.empty)}>No roles match that search yet.</p> : null}
              {filtered.length > LIST_LIMIT ? (
                <Reveal><Link to={team ? `/jobs?dept=${encodeURIComponent(team)}` : '/jobs'} className={cx(s.btn, s.secondary, s.more)}>See all {filtered.length} roles <Icon name="arrowr" size={16} className={s.arr} /></Link></Reveal>
              ) : null}
            </>
          ) : null}
        </div>
      </section>

      <section className={cx(s.section, s.cta)} aria-labelledby="cta-title">
        <div className={s.wrap}>
          <Reveal className={s.ctaPanel}>
            <CtaBubbles />
            <div>
              {all.length ? (
                <p className={s.ctaCount}><strong>{all.length}</strong> open {all.length === 1 ? 'role' : 'roles'} across <strong>{teams.length}</strong> {teams.length === 1 ? 'team' : 'teams'}</p>
              ) : null}
              <SplitHeading id="cta-title" text="Start your next chapter today" className={s.ctaTitle} />
              <p className={s.ctaText}>{accepting ? 'We reply to every application.' : config.data?.closedMessage || 'Applications are closed for now. Roles stay visible so you can see what is coming.'}</p>
            </div>
            <div className={s.ctaActions}>
              <Link to="/jobs" className={cx(s.btn, s.ctaPrimary)}>Explore open roles <Icon name="arrowr" size={16} className={s.arr} /></Link>
              <Link to="/status" className={cx(s.btn, s.ctaSecondary)}>Check my status</Link>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
