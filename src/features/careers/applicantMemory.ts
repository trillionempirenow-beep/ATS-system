/**
 * What the careers site remembers on this device, and nowhere else:
 * - an unfinished application per role (Zeigarnik effect: an unfinished task pulls people back),
 *   kept 7 days and cleared on submit. Uploaded files are never kept.
 * - the contact details of the last application sent from this device (default effect and
 *   recognition over recall: the next application and the status page start filled in).
 * Storage can be unavailable (private windows, blocked site data): every read and write is guarded.
 */
const DRAFT_DAYS = 7;
const draftKey = (slug: string) => `strtm:apply-draft:${slug}`;
const PROFILE_KEY = 'strtm:applicant';

export interface ApplicantProfile { name: string; email: string; phoneCountry: string; phoneNumber: string }

function read<T>(key: string): T | null {
  try { const raw = window.localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}
function write(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable: nothing is remembered */ }
}
function remove(key: string) {
  try { window.localStorage.removeItem(key); } catch { /* ignore */ }
}

export function loadDraft<T>(slug: string): T | null {
  const d = read<{ savedAt: number; values: T }>(draftKey(slug));
  if (!d) return null;
  if (Date.now() - d.savedAt > DRAFT_DAYS * 86_400_000) { remove(draftKey(slug)); return null; }
  return d.values;
}
export const hasDraft = (slug: string) => loadDraft(slug) !== null;
export const saveDraft = (slug: string, values: unknown) => write(draftKey(slug), { savedAt: Date.now(), values });
export const clearDraft = (slug: string) => remove(draftKey(slug));

export const loadProfile = () => read<ApplicantProfile>(PROFILE_KEY);
export const saveProfile = (p: ApplicantProfile) => write(PROFILE_KEY, p);
