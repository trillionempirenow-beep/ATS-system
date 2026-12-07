import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { USERS, anon, getApp, signIn } from '../helpers.js';

describe('authentication', () => {
  it('signs in with a password hash written by PHP and returns role and permissions', async () => {
    const s = await signIn(USERS.recruiter);
    expect(s.me.role).toBe('recruiter');
    expect(s.me.permissions).toEqual(expect.arrayContaining(['job_management', 'job_posting']));
    const me = await s.agent.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
  });

  it('ends a sign-in after 12 idle hours (30 days with Remember me); only real activity extends it', async () => {
    const { sql } = await import('../../server/db/client.js');
    const minutesLeft = async (userId: number) => {
      const [r] = await sql<{ m: number }[]>`select extract(epoch from (max(expires_at) - now())) / 60 as m from sessions where user_id = ${userId}`;
      return Number(r!.m);
    };
    const s = await signIn(USERS.recruiter);
    expect(await minutesLeft(s.me.id)).toBeGreaterThan(719);
    expect(await minutesLeft(s.me.id)).toBeLessThanOrEqual(720);

    // Five minutes left, last seen ten minutes ago: background polling does not extend it, real use does.
    await sql`update sessions set expires_at = now() + interval '5 minutes', last_seen_at = now() - interval '10 minutes' where user_id = ${s.me.id}`;
    await s.agent.get('/api/v1/auth/me').expect(200);
    expect(await minutesLeft(s.me.id)).toBeLessThan(6);
    await s.agent.get('/api/v1/auth/me').set('X-Active', '1').expect(200);
    expect(await minutesLeft(s.me.id)).toBeGreaterThan(719);

    // Once the time is up, the next request is told the session ended.
    await sql`update sessions set expires_at = now() - interval '1 second' where user_id = ${s.me.id}`;
    const ended = await s.agent.get('/api/v1/auth/me');
    expect(ended.status).toBe(401);
    expect(ended.body.error.code).toBe('session_expired');

    const kept = request.agent(await getApp());
    const login = await kept.post('/api/v1/auth/login').send({ email: USERS.recruiter, password: 'password', remember: true }).expect(200);
    expect(await minutesLeft(login.body.data.id)).toBeGreaterThan(43199);
    expect(await minutesLeft(login.body.data.id)).toBeLessThanOrEqual(43200);
  });

  it('gives one generic message for a wrong password', async () => {
    const res = await (await anon()).post('/api/v1/auth/login').send({ email: USERS.recruiter, password: 'wrong' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password.');
  });

  it('blocks pending and suspended accounts with their own message and no session', async () => {
    const pending = await (await anon()).post('/api/v1/auth/login').send({ email: 'hana.kim@acme.test', password: 'password' });
    expect(pending.status).toBe(403);
    expect(pending.body.error.details.accountStatus).toBe('pending');
    expect(pending.headers['set-cookie']).toBeUndefined();
    const suspended = await (await anon()).post('/api/v1/auth/login').send({ email: 'leo.martins@acme.test', password: 'password' });
    expect(suspended.body.error.message).toMatch(/suspended/);
  });

  it('refuses writes without the CSRF token', async () => {
    const s = await signIn(USERS.recruiter);
    const res = await s.agent.post('/api/v1/auth/logout');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('csrf_failed');
    const ok = await s.agent.post('/api/v1/auth/logout').set('X-CSRF-Token', s.csrf);
    expect(ok.status).toBe(200);
    const after = await s.agent.get('/api/v1/auth/me');
    expect(after.status).toBe(401);
  });

  it('never reveals whether an address exists when a reset is requested', async () => {
    const a = await (await anon()).post('/api/v1/auth/forgot-password').send({ email: 'nobody@acme.test' });
    const b = await (await anon()).post('/api/v1/auth/forgot-password').send({ email: USERS.admin });
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect(a.body).toEqual(b.body);
  });
});
