import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { FieldErrors, Resolver } from 'react-hook-form';
import { Link, useBlocker, useParams } from 'react-router-dom';
import { z } from 'zod';
import { applyFieldsSchema, refineApply, type ApplyInput, type ApplyResultDto } from '@shared/api/public';
import { APPLY_SOURCES } from '@shared/domain/pipeline';
import { limitPhoneInput } from '@shared/domain/phone';
import { UPLOAD_RULES, formatBytes } from '@shared/api/uploads';
import { Icon } from '@/components/icon/Icon';
import { CountryPhoneSelect } from '@/components/ui/CountryPhoneSelect';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Display';
import { Checkbox, Dropzone, Field, FilePickButton, FileRow, Select, TextInput, Textarea, formStyles } from '@/components/ui/Form';
import { surfaceStyles } from '@/components/ui/Surface';
import { usePublicConfig } from '@/app/layouts/PublicLayout';
import { ErrorState, Notice, Skeleton } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Overlay';
import { api, ApiError, errorMessage } from '@/lib/api';
import { applyServerErrors } from '@/lib/forms';
import { uploadFile } from '@/lib/upload';
import { cx } from '@/lib/cx';
import { scrollToTop } from '@/lib/motion';
import { usePublicJob } from './api';
import { RoleNotFound } from './RoleNotFound';
import { clearDraft, loadDraft, loadProfile, saveDraft, saveProfile } from './applicantMemory';
import s from './Careers.module.css';

const formSchema = applyFieldsSchema.omit({ resumeUploadId: true, photoUploadId: true, confirm: true }).extend({ confirm: z.boolean() }).superRefine(refineApply);
type FormValues = z.input<typeof formSchema>;

/**
 * zod runs the cross-field rules (phone for the chosen country, the portfolio link, "Tell us
 * where") only once every other field passes, so a bad phone number surfaced only after the
 * name and email were fixed. This runs those rules on every check and adds what is missing,
 * so all problems show at once.
 */
const zod = zodResolver(formSchema);
const resolver: Resolver<FormValues> = async (values, context, options) => {
  const result = await zod(values, context, options);
  const errors = result.errors as FieldErrors<FormValues>;
  const extra: FieldErrors<FormValues> = {};
  refineApply(values as Parameters<typeof refineApply>[0], {
    addIssue: (issue: { path?: Array<string | number>; message?: string }) => {
      const field = issue.path?.[0] as keyof FormValues | undefined;
      if (field && !errors[field] && !extra[field]) extra[field] = { type: 'custom', message: issue.message ?? 'Check this field.' };
    },
    path: [],
  } as unknown as z.RefinementCtx);
  if (!Object.keys(extra).length) return result;
  return { values: {}, errors: { ...errors, ...extra } };
};

interface UploadState { name: string; size: number; progress: number | null; id: string | null; error: string | null }

function useUpload(purpose: 'resume' | 'candidate_photo') {
  const [state, setState] = useState<UploadState | null>(null);
  const pick = async (file: File) => {
    setState({ name: file.name, size: file.size, progress: 0, id: null, error: null });
    try {
      const id = await uploadFile(purpose, file, (p) => setState((st) => (st ? { ...st, progress: p } : st)));
      setState({ name: file.name, size: file.size, progress: null, id, error: null });
    } catch (e) {
      setState({ name: file.name, size: file.size, progress: null, id: null, error: errorMessage(e) });
    }
  };
  return { state, pick, clear: () => setState(null) };
}

export function ApplyPage() {
  const { slug = '' } = useParams();
  const job = usePublicJob(slug);
  const company = usePublicConfig().data?.companyName ?? 'Strtm';
  const resume = useUpload('resume');
  const photo = useUpload('candidate_photo');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [result, setResult] = useState<ApplyResultDto | null>(null);
  // `source` starts unchosen, so the select shows its placeholder.
  const blank = { name: '', email: '', phoneCountry: 'PH', phoneNumber: '', coverLetter: '', whyUs: '', source: undefined, sourceOther: '', portfolio: '', confirm: false } as unknown as FormValues;
  const { register, handleSubmit, control, reset, setError, setFocus, setValue, getValues, trigger, formState: { errors, isSubmitting, isDirty, isSubmitted } } = useForm<FormValues>({
    resolver,
    defaultValues: blank,
  });
  const v = useWatch({ control });
  // Zeigarnik effect: an unfinished application for this role comes back where it was left.
  // Default effect: otherwise, the contact details of the last application from this device are filled in.
  const [memory, setMemory] = useState<'draft' | 'profile' | null>(null);
  useEffect(() => {
    const draft = loadDraft<Partial<FormValues>>(slug);
    if (draft) { reset({ ...blank, ...draft, confirm: false }, { keepDefaultValues: true }); setMemory('draft'); return; }
    const profile = loadProfile();
    if (profile) { reset({ ...blank, ...profile }); setMemory('profile'); }
    // Once per role.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  // Keep the unfinished application as it is typed (not the files, and not the consent box).
  useEffect(() => {
    if (!isDirty) return;
    const t = window.setTimeout(() => { const { confirm: _c, ...rest } = getValues(); saveDraft(slug, rest); }, 500);
    return () => window.clearTimeout(t);
  }, [v, isDirty, slug, getValues]);
  const startOver = () => { clearDraft(slug); reset(blank); setMemory(null); };
  useEffect(() => { if (job.data) document.title = `Apply · ${job.data.title}`; }, [job.data]);
  useEffect(() => () => { if (photoPreview) URL.revokeObjectURL(photoPreview); }, [photoPreview]);

  // Leaving with a half-written application loses it: ask first, both for in-app links and for closing the tab.
  const unsaved = !result && !isSubmitting && (isDirty || Boolean(resume.state) || Boolean(photo.state));
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const progress = useMemo(() => [
    { label: 'Name', done: Boolean(v.name?.trim()) },
    { label: 'Email', done: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email ?? '') },
    { label: 'Cover letter', done: Boolean(v.coverLetter?.trim()) },
    { label: 'How you heard about us', done: Boolean(v.source) && (v.source !== 'other' || Boolean(v.sourceOther?.trim())) },
    { label: 'Resume', done: Boolean(resume.state?.id) },
  ], [v, resume.state]);
  const doneCount = progress.filter((p) => p.done).length;

  if (job.error instanceof ApiError && job.error.status === 404) return <RoleNotFound />;
  if (job.isError) return <ErrorState onRetry={() => void job.refetch()} />;
  if (!job.data) return <div className={s.applyGrid}><Skeleton height={640} radius={14} /><Skeleton height={360} radius={14} /></div>;
  const j = job.data;

  if (result) {
    return (
      // Peak-end rule: the last screen of the journey is its high point, and says what happens next.
      <div className={s.result} role="status">
        <span className={cx(s.resultIcon, s.resultPop)}><Icon name="checkcircle" size={28} /></span>
        <h1 className={s.resultTitle}>You applied for {j.title}</h1>
        <p style={{ color: 'var(--text2)' }}>
          {result.confirmationEmail === 'sent'
            ? <>We sent a confirmation to <strong>{result.email}</strong>. Keep your application ID to check progress at any time.</>
            : <>Keep your application ID and the email you used (<strong>{result.email}</strong>) to check progress at any time.</>}
        </p>
        <div className={s.idBox}><span>Application ID</span><strong>{result.applicationId}</strong></div>
        <ol className={s.nextSteps} aria-label="What happens next">
          <li className={s.nextDone}><strong>Applied</strong><span>Today. You can follow every step on your status page.</span></li>
          <li><strong>Review</strong><span>The hiring team reads your application.</span></li>
          <li><strong>Interview</strong><span>If it's a match, you pick a time and join from your browser.</span></li>
          <li><strong>Decision</strong><span>You hear back either way, with a reason if it's a no.</span></li>
        </ol>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <ButtonLink to={result.statusPath}>View application status</ButtonLink>
          <ButtonLink to="/jobs" variant="secondary">Browse other open roles</ButtonLink>
        </div>
      </div>
    );
  }

  if (!j.acceptingApplications) {
    return (
      <div className={s.narrow}>
        <Notice tone="warning" title={j.full ? 'This role is full' : 'Applications are closed'}>{j.closedReason}</Notice>
        <ButtonLink to="/jobs" variant="secondary">Browse other open roles</ButtonLink>
      </div>
    );
  }

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const uploading = resume.state?.progress !== null && resume.state?.progress !== undefined;
    const resumeMissing = !resume.state?.id;
    if (uploading) setResumeError('Your resume is still uploading. Submit again when it finishes.');
    else if (resumeMissing) setResumeError('Attach your resume to continue.');
    else setResumeError(null);
    if (!values.confirm) setConfirmError('Please confirm your details are accurate before submitting.'); else setConfirmError(null);
    // Take the user to the first problem, in page order.
    if (uploading || resumeMissing) { document.getElementById('apply-resume')?.querySelector<HTMLElement>('[role="button"], button')?.focus(); return; }
    if (!values.confirm) { setFocus('confirm'); return; }
    try {
      const payload: ApplyInput = { ...values, confirm: true, resumeUploadId: resume.state!.id!, photoUploadId: photo.state?.id ?? null } as ApplyInput;
      const res = await api.post<ApplyResultDto>(`/public/jobs/${encodeURIComponent(j.slug)}/apply`, payload);
      clearDraft(slug);
      saveProfile({ name: values.name, email: values.email, phoneCountry: values.phoneCountry ?? 'PH', phoneNumber: values.phoneNumber ?? '' });
      setResult(res);
      scrollToTop();
    } catch (e) {
      if (e instanceof ApiError && (e.fields.resume || e.fields.resumeUploadId)) {
        setResumeError(e.fields.resume ?? e.fields.resumeUploadId ?? e.message);
        resume.clear();
      }
      setFormError(applyServerErrors(e, setError, ['name', 'email', 'phoneNumber', 'coverLetter', 'whyUs', 'source', 'sourceOther', 'portfolio']));
    }
  });

  return (
    <div>
      <header className={s.applyHead}>
        <div className={s.cardBadges}>
          <span style={{ color: 'var(--text2)' }}>{j.department ?? 'Strtm'}</span>
          <span style={{ color: 'var(--text3)' }}>·</span>
          <span style={{ color: 'var(--text2)' }}>{j.location || 'Location flexible'}</span>
        </div>
        <h1 className={s.statusTitle}>Apply · {j.title}</h1>
        <Link to="/jobs" className={s.back}>Browse other open roles<Icon name="arrowr" size={14} /></Link>
      </header>
      <form className={s.applyGrid} onSubmit={onSubmit} noValidate>
        <div className={s.formCard}>
          {/* Goal-gradient effect: progress stays in view on phones (the summary card is far below), and the
              message warms up as the end gets close. */}
          <div className={s.goal} aria-live="polite">
            <span className={s.goalText}>
              {doneCount === progress.length ? 'All set. Review and submit below'
                : doneCount === progress.length - 1 ? 'Almost there: 1 step to go'
                : `${doneCount} of ${progress.length} done`}
            </span>
            <span className={s.goalBar} aria-hidden><i style={{ width: `${(doneCount / progress.length) * 100}%` }} /></span>
          </div>
          {memory === 'draft' ? (
            <Notice tone="info" title="Welcome back: your unfinished application is here">
              We kept your answers on this device. Attach your resume again to finish. <button type="button" className={s.inlineLink} onClick={startOver}>Start over</button>
            </Notice>
          ) : memory === 'profile' ? (
            <p className={s.memoryNote}>Your details are filled in from your last application on this device. <button type="button" className={s.inlineLink} onClick={startOver}>Clear them</button></p>
          ) : null}
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          {/* Common region and proximity: the long form reads as three short groups. */}
          <h2 className={s.formSection}>About you</h2>
          <div className={formStyles.grid2}>
            <Field label="Full name" required error={errors.name?.message}><TextInput autoComplete="name" {...register('name')} /></Field>
            <Field label="Email" required error={errors.email?.message}><TextInput type="email" autoComplete="email" spellCheck={false} {...register('email')} /></Field>
          </div>
          <Field label="Phone" optional error={errors.phoneNumber?.message}>
            <div className={s.phoneRow}>
              <Controller control={control} name="phoneCountry" render={({ field }) => (
                <CountryPhoneSelect value={field.value ?? 'PH'} invalid={Boolean(errors.phoneNumber)}
                  onChange={(iso) => {
                    field.onChange(iso);
                    // The phone rules depend on the country: trim the number to the new country's
                    // length, and re-check it once errors are showing.
                    const trimmed = limitPhoneInput(iso, getValues('phoneNumber') ?? '');
                    if (trimmed !== getValues('phoneNumber')) setValue('phoneNumber', trimmed, { shouldDirty: true });
                    if (isSubmitted) void trigger('phoneNumber');
                  }} />
              )} />
              {/* Digits and separators only, and never more digits than the chosen country's numbers have:
                  letters and extra digits are not accepted as you type. */}
              <TextInput type="tel" inputMode="tel" autoComplete="tel-national" aria-label="Phone number" aria-invalid={errors.phoneNumber ? true : undefined}
                placeholder={(v.phoneCountry ?? 'PH') === 'PH' ? '917 555 0199…' : 'Phone number…'}
                {...register('phoneNumber', {
                  onChange: (e: { target: HTMLInputElement }) => {
                    const clean = limitPhoneInput(getValues('phoneCountry') ?? 'PH', e.target.value);
                    if (clean !== e.target.value) setValue('phoneNumber', clean, { shouldDirty: true });
                  },
                })} />
            </div>
          </Field>
          <h2 className={s.formSection}>Your application</h2>
          <div className={formStyles.grid2}>
            <Field label="How did you hear about us?" required error={errors.source?.message}>
              <Select placeholder="Select an option" {...register('source')} options={Object.entries(APPLY_SOURCES).map(([value, label]) => ({ value, label }))} />
            </Field>
            {v.source === 'other' ? (
              <Field label="Tell us where" required error={errors.sourceOther?.message}><TextInput maxLength={70} autoComplete="off" {...register('sourceOther')} /></Field>
            ) : <div />}
          </div>
          <Field label="Cover letter" required error={errors.coverLetter?.message}>
            <Textarea rows={6} maxLength={8000} showCount {...register('coverLetter')} />
          </Field>
          <Field label={`Why do you want to work at ${company}?`} required error={errors.whyUs?.message}>
            <Textarea rows={4} maxLength={4000} {...register('whyUs')} />
          </Field>
          {/* Progressive disclosure: optional, so it stays a link until wanted (always shown once filled in or in error). */}
          {portfolioOpen || errors.portfolio || v.portfolio?.trim() ? (
            <Field label="Portfolio URL" optional error={errors.portfolio?.message}>
              <TextInput type="url" icon="link" autoComplete="url" spellCheck={false} placeholder="https://yourportfolio.com…" autoFocus={portfolioOpen && !v.portfolio} {...register('portfolio')} />
            </Field>
          ) : (
            <button type="button" className={s.addLink} onClick={() => setPortfolioOpen(true)}><Icon name="plus" size={16} />Add a portfolio link</button>
          )}

          <h2 className={s.formSection}>Files</h2>
          <div className={formStyles.field}>
            <span className={formStyles.label}>Profile picture <span className={formStyles.optional}>optional</span></span>
            <div className={s.photoRow}>
              <Avatar name={v.name || 'You'} src={photoPreview} size={56} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 13, color: 'var(--text3)' }}>JPG, PNG or WEBP · max 3{' '}MB</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <FilePickButton accept="image/jpeg,image/png,image/webp" icon="image" label={photo.state ? 'Change photo' : 'Upload photo'}
                    onFile={(f) => { setPhotoPreview(URL.createObjectURL(f)); void photo.pick(f); }} />
                  {photo.state ? <Button size="sm" variant="ghost" onClick={() => { photo.clear(); setPhotoPreview(null); }}>Remove</Button> : null}
                </div>
                {photo.state?.error ? <span className={formStyles.error}><Icon name="alert" size={14} />{photo.state.error}</span> : null}
              </div>
            </div>
          </div>

          <div className={formStyles.field} id="apply-resume">
            <span className={formStyles.label}>Resume <span className={formStyles.req} aria-hidden>*</span></span>
            {resume.state && !resume.state.error ? (
              <FileRow name={resume.state.name} progress={resume.state.progress}
                sub={resume.state.progress !== null ? `Uploading… ${resume.state.progress}%` : `${formatBytes(resume.state.size)} · uploaded just now`}
                onRemove={() => resume.clear()} />
            ) : (
              <Dropzone accept=".pdf,.doc,.docx" error={Boolean(resumeError || resume.state?.error)} title="Drop your resume here, or browse" hint={UPLOAD_RULES.resume.label}
                onFile={(f) => { setResumeError(null); void resume.pick(f); }} />
            )}
            {resume.state?.error || resumeError ? <span className={formStyles.error} role="alert"><Icon name="alert" size={14} />{resume.state?.error ?? resumeError}</span> : null}
          </div>
        </div>

        <aside className={s.aside}>
          <div className={s.applyCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <strong>Application progress</strong>
              <span className="num" style={{ color: 'var(--text2)' }}>{doneCount} / {progress.length}</span>
            </div>
            <ul className={s.progressList}>
              {progress.map((p) => (
                <li key={p.label} className={cx(s.progressItem, p.done && s.progressDone)}><Icon name={p.done ? 'checkcircle' : 'clock'} size={16} />{p.label}</li>
              ))}
            </ul>
            <hr className={surfaceStyles.divider} />
            <strong>Review and submit</strong>
            <dl className={s.summary}>
              <dt>Name</dt><dd>{v.name?.trim() || '—'}</dd>
              <dt>Email</dt><dd>{v.email?.trim() || '—'}</dd>
              <dt>Resume</dt><dd>{resume.state?.id ? 'Uploaded' : 'Not uploaded'}</dd>
              <dt>Cover letter</dt><dd className="num">{(v.coverLetter ?? '').length} chars</dd>
              <dt>Portfolio</dt><dd>{v.portfolio?.trim() ? 'Provided' : 'Not provided'}</dd>
            </dl>
            <Checkbox label="I confirm the information above is accurate and I consent to reviewing my application." {...register('confirm')} />
            {confirmError ? <span className={formStyles.error} role="alert"><Icon name="alert" size={14} />{confirmError}</span> : null}
            <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
              {isSubmitting ? 'Submitting…' : 'Submit application'}
            </Button>
          </div>
          {j.related.length ? (
            <div className={s.softCard}>
              <strong>Other open positions</strong>
              <div className={s.otherRoles}>
                {j.related.map((r) => (
                  <Link key={r.id} to={`/jobs/${r.slug}`} className={s.otherRole}><span>{r.title}</span><span style={{ color: 'var(--text3)' }}>{r.department}</span></Link>
                ))}
              </div>
            </div>
          ) : null}
        </aside>
      </form>
      <Modal open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} title="Leave your application?" role="alertdialog"
        footer={<><Button variant="secondary" onClick={() => blocker.reset?.()}>Keep editing</Button><Button variant="danger" onClick={() => blocker.proceed?.()}>Leave for now</Button></>}>
        <p style={{ color: 'var(--text2)' }}>Your application hasn't been submitted. Your answers stay saved on this device for 7 days, but uploaded files are not kept.</p>
      </Modal>
    </div>
  );
}
