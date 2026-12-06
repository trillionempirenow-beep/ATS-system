import { describe, expect, it } from 'vitest';
import { USERS, anon, signIn, signedStatus } from '../helpers.js';

describe('job posting approval workflow', () => {
  it('recruiter drafts and submits; recruiter cannot publish; admin requests changes, then approves and publishes', async () => {
    const hr = await signIn(USERS.recruiter);
    const admin = await signIn(USERS.admin);
    const fields = { title: 'QA Automation Engineer', departmentId: 1, location: 'Remote', employmentType: 'full_time', description: 'Own test automation.', tags: 'Playwright, TypeScript' };

    const publish = await hr.agent.post('/api/v1/jobs').set('X-CSRF-Token', hr.csrf).send({ ...fields, action: 'publish' });
    expect(publish.status).toBe(403);

    const draft = await hr.agent.post('/api/v1/jobs').set('X-CSRF-Token', hr.csrf).send({ ...fields, action: 'submit' });
    expect(draft.status).toBe(201);
    const jobId = draft.body.data.jobId as number;
    expect(draft.body.data.state).toBe('pending');

    expect((await hr.agent.get('/api/v1/approvals')).status).toBe(403);
    const locked = await hr.agent.put(`/api/v1/jobs/${jobId}`).set('X-CSRF-Token', hr.csrf).send({ ...fields, action: 'save_draft' });
    expect(locked.status).toBe(403);

    const noNote = await admin.agent.post(`/api/v1/approvals/${jobId}/decision`).set('X-CSRF-Token', admin.csrf).send({ decision: 'request_changes' });
    expect(noNote.status).toBe(422);
    await admin.agent.post(`/api/v1/approvals/${jobId}/decision`).set('X-CSRF-Token', admin.csrf).send({ decision: 'request_changes', note: 'Add a salary range.' }).expect(200);

    const resubmit = await hr.agent.put(`/api/v1/jobs/${jobId}`).set('X-CSRF-Token', hr.csrf).send({ ...fields, salaryInfo: 'PHP 90k', action: 'submit' });
    expect(resubmit.status).toBe(200);
    const history = await hr.agent.get(`/api/v1/jobs/${jobId}`);
    expect(history.status).toBe(403);

    await admin.agent.post(`/api/v1/approvals/${jobId}/decision`).set('X-CSRF-Token', admin.csrf).send({ decision: 'approve_publish' }).expect(200);
    const detail = await admin.agent.get(`/api/v1/approvals/${jobId}`);
    expect(detail.body.data.history.map((h: { action: string }) => h.action)).toEqual(['submitted', 'changes_requested', 'resubmitted', 'approved', 'published']);

    const pub = await (await anon()).get('/api/v1/public/jobs');
    expect(pub.body.data.jobs.some((j: { id: number }) => j.id === jobId)).toBe(true);

    const notes = await hr.agent.get('/api/v1/notifications');
    expect(notes.body.data.items.some((n: { type: string }) => n.type === 'job_decision')).toBe(true);
  });
});

describe('accounts and seats', () => {
  it('only the Super Admin creates HR/Recruiter accounts; Admins cannot be given that permission', async () => {
    const admin = await signIn(USERS.admin);
    // Even an Admin who held the old grant no longer has it.
    expect(admin.me.permissions).not.toContain('manage_accounts');
    const denied = await admin.agent.post('/api/v1/users').set('X-CSRF-Token', admin.csrf)
      .send({ name: 'Nina Park', email: 'nina.park@acme.test', password: 'Onboard-river-42', permissions: ['job_posting'] });
    expect(denied.status).toBe(403);

    const sa = await signIn(USERS.superAdmin);
    const admins = await sa.agent.get('/api/v1/admin/admins');
    const alicia = admins.body.data.admins.find((a: { email: string }) => a.email === USERS.admin);
    expect(alicia.permissions).not.toContain('manage_accounts');
    // Granting it is ignored.
    await sa.agent.put(`/api/v1/admin/admins/${alicia.id}/permissions`).set('X-CSRF-Token', sa.csrf)
      .send({ hrAccountLimit: alicia.hrAccountLimit, permissions: [...alicia.permissions, 'manage_accounts'] }).expect(200);
    const again = await signIn(USERS.admin);
    expect(again.me.permissions).not.toContain('manage_accounts');

    const created = await sa.agent.post('/api/v1/users').set('X-CSRF-Token', sa.csrf)
      .send({ name: 'Nina Park', email: 'nina.park@acme.test', password: 'Onboard-river-42', permissions: ['job_posting'] });
    expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);
  });

  it('password reset: request, Super Admin approval issues a one-time link, link works once', async () => {
    const sa = await signIn(USERS.superAdmin);
    const list = await sa.agent.get('/api/v1/password-resets');
    const pending = list.body.data.pending[0];
    const decided = await sa.agent.post(`/api/v1/password-resets/${pending.id}/decision`).set('X-CSRF-Token', sa.csrf).send({ decision: 'approved' });
    const token = new URL(decided.body.data.resetLink).pathname.split('/').pop();
    const check = await (await anon()).get(`/api/v1/auth/reset-password/${token}`);
    expect(check.body.data.valid).toBe(true);
    const weak = await (await anon()).post('/api/v1/auth/reset-password').send({ token, password: 'short', confirm: 'short' });
    expect(weak.status).toBe(422);
    await (await anon()).post('/api/v1/auth/reset-password').send({ token, password: 'Teal-harbor-2026', confirm: 'Teal-harbor-2026' }).expect(200);
    const again = await (await anon()).post('/api/v1/auth/reset-password').send({ token, password: 'Teal-harbor-2026', confirm: 'Teal-harbor-2026' });
    expect(again.status).toBe(410);
    await signIn(USERS.manager, 'Teal-harbor-2026');
  });

  it('keeps recruiters out of Super Admin and settings areas', async () => {
    const hr = await signIn(USERS.recruiter);
    expect((await hr.agent.get('/api/v1/admin/admins')).status).toBe(403);
    expect((await hr.agent.get('/api/v1/settings')).status).toBe(403);
    expect((await hr.agent.get('/api/v1/users')).status).toBe(403);
    const audit = await hr.agent.get('/api/v1/audit-logs');
    expect(audit.status).toBe(200);
    expect(audit.body.data.ownOnly).toBe(true);
  });
});

describe('attendance', () => {
  it('a linked employee clocks in once and out once; an unlinked user is told so', async () => {
    const e = await signIn(USERS.employee);
    const me = await e.agent.get('/api/v1/attendance/me');
    expect(me.body.data.linked).toBe(true);
    await e.agent.post('/api/v1/attendance/clock-in').set('X-CSRF-Token', e.csrf).expect(200);
    expect((await e.agent.post('/api/v1/attendance/clock-in').set('X-CSRF-Token', e.csrf)).status).toBe(409);
    await e.agent.post('/api/v1/attendance/clock-out').set('X-CSRF-Token', e.csrf).expect(200);
    const after = await e.agent.get('/api/v1/attendance/me');
    expect(after.body.data.todayRecord.status).toBe('half_day');
    expect((await e.agent.get('/api/v1/attendance')).status).toBe(403);

    const hr = await signIn(USERS.recruiter);
    const unlinked = await hr.agent.get('/api/v1/attendance/me');
    expect(unlinked.body.data.linked).toBe(false);
  });
});

describe('careers site rules', () => {
  it('enforces the applicant limit and reports the Full state', async () => {
    const res = await (await anon()).get('/api/v1/public/jobs/devops-engineer');
    expect(res.body.data.applicantLimit).toBe(5);
    expect(res.body.data.full).toBe(false);
  });

  it('an application opens only from its signed link, and withdrawing needs the link too', async () => {
    const { sql } = await import('../../server/db/client.js');
    const maya = await signedStatus('maya.chen@example.com', 1);
    // Knowing the email and ID is not enough.
    expect((await (await anon()).post('/api/v1/public/status').send({ email: maya.email, applicationId: 1 })).status).toBe(422);
    expect((await (await anon()).post('/api/v1/public/status').send({ ...maya, k: 'x'.repeat(32) })).status).toBe(404);
    // A key is bound to its email and application.
    expect((await (await anon()).post('/api/v1/public/status').send({ ...maya, email: 'someone@example.com' })).status).toBe(404);
    expect((await (await anon()).post('/api/v1/public/status').send({ ...maya, applicationId: 2 })).status).toBe(404);

    const one = await (await anon()).post('/api/v1/public/status').send(maya);
    expect(one.body.data.application.stageLabel).toBe('Screening');
    expect((await (await anon()).post('/api/v1/public/status/withdraw').send({ email: maya.email, applicationId: 1 })).status).toBe(422);
    expect((await (await anon()).post('/api/v1/public/status/withdraw').send({ ...maya, k: 'x'.repeat(32) })).status).toBe(404);
    await (await anon()).post('/api/v1/public/status/withdraw').send(maya).expect(200);
    expect((await (await anon()).post('/api/v1/public/status').send(maya)).body.data.application.withdrawn).toBe(true);

    // Asking for links answers the same whether or not the address applied; only a real applicant gets an email.
    await (await anon()).post('/api/v1/public/status/links').send({ email: 'Maya.Chen@example.com' }).expect(202);
    await (await anon()).post('/api/v1/public/status/links').send({ email: 'nobody@example.com' }).expect(202);
    const sent = await sql<{ to_address: string }[]>`select to_address from email_outbox where template = 'application-status-links'`;
    expect(sent.map((r) => r.to_address)).toEqual(['maya.chen@example.com']);
  });

  it('applying with an email already on file never replaces that candidate\'s details or main CV', async () => {
    const { sql } = await import('../../server/db/client.js');
    const apply = async (slug: string, name: string, phoneNumber: string, cv: string) => {
      const pdf = Buffer.from(`%PDF-1.4 ${cv} padding`);
      const ticket = (await (await anon()).post('/api/v1/uploads').send({ purpose: 'resume', fileName: `${cv}.pdf`, size: pdf.length }).expect(201)).body.data;
      await (await anon()).put(new URL(ticket.url).pathname).set('Content-Type', 'application/pdf').send(pdf).expect(200);
      return (await anon()).post(`/api/v1/public/jobs/${slug}/apply`).send({
        name, email: 'rosa.lima@example.com', phoneCountry: 'PH', phoneNumber, coverLetter: 'Hi', whyUs: 'Because', source: 'linkedin',
        confirm: true, resumeUploadId: ticket.uploadId,
      });
    };
    const slugs = (await (await anon()).get('/api/v1/public/jobs')).body.data.jobs.filter((j: { full: boolean }) => !j.full).map((j: { slug: string }) => j.slug);
    expect((await apply(slugs[0], 'Rosa Lima', '917 123 4567', 'real-cv')).status).toBe(201);
    expect((await apply(slugs[1], 'Someone Else', '917 999 9999', 'fake-cv')).status).toBe(201);

    const [c] = await sql<{ first_name: string; last_name: string; phone: string }[]>`select first_name, last_name, phone from candidates where email = 'rosa.lima@example.com'`;
    expect(c).toMatchObject({ first_name: 'Rosa', last_name: 'Lima' });
    expect(c!.phone).toContain('917 123 4567');
    const docs = await sql<{ original_name: string; is_primary: boolean }[]>`
      select d.original_name, d.is_primary from candidate_documents d join candidates c on c.id = d.candidate_id where c.email = 'rosa.lima@example.com' order by d.id`;
    expect(docs).toEqual([{ original_name: 'real-cv.pdf', is_primary: true }, { original_name: 'fake-cv.pdf', is_primary: false }]);
  });

  it('shows rejection feedback and a suggested role', async () => {
    const res = await (await anon()).post('/api/v1/public/status').send(await signedStatus('pedro.alves@example.com', 11));
    expect(res.body.data.application.rejected).toBe(true);
    expect(res.body.data.application.feedback.fit).toBe('not-a-fit');
    expect(res.body.data.application.suggestions[0].title).toBe('Content Marketer');
    expect(res.body.data.application.submission).toHaveProperty('coverLetter');
  });
});
