import type { Inspection, Job, Photo, Task } from './types';
import type { FridayDraft } from '../../supabase/functions/_shared/fridayEmail';

export { renderEmail, type FridayDraft } from '../../supabase/functions/_shared/fridayEmail';

/**
 * The Friday build-update email to a client. Built from the schedule, passed inspections and the photos the office
 * marked client-visible. It is always a DRAFT: the office reads and edits it, then sends it (from Blake) or skips it.
 * It never carries money, sub names or step notes.
 */


const NO_CLIENT: Job['job_type'][] = ['spec', 'rental', 'flip'];
export const MAX_PHOTOS = 8;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const plusDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };

/** Monday of the week that holds this date (local time). */
export function weekOf(today: Date): string {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
}

/** "Nov 23" from a Monday. */
export const weekLabel = (monday: string) => parse(monday).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** Jobs that get a Friday update: someone's home (not our own spec, rental or flip), under way, with a client email. */
export const getsUpdate = (j: Job) => j.status === 'active' && !NO_CLIENT.includes(j.job_type) && /\S+@\S+\.\S+/.test(j.client_email ?? '');

const localDay = (ts: string) => iso(new Date(ts));      // a timestamp's calendar day where the office is
const inWeek = (day: string | null | undefined, mon: string) => !!day && day >= mon && day < plusDays(mon, 7);

export function draftFor(job: Job, tasks: Task[], photos: Photo[], inspections: Inspection[], today: Date): FridayDraft {
  const mon = weekOf(today), nextMon = plusDays(mon, 7);
  const mine = tasks.filter((t) => t.job_id === job.id).sort((a, b) => a.start_date.localeCompare(b.start_date) || a.sort - b.sort);
  const done = mine.filter((t) => t.status === 'done' && t.completed_at && inWeek(localDay(t.completed_at), mon)).map((t) => t.name);
  const passed = inspections.filter((i) => i.job_id === job.id && i.result === 'passed' && inWeek(i.result_date, mon))
    .map((i) => `${i.name} inspection passed`);
  const working = mine.filter((t) => t.status === 'in_progress').map((t) => t.name);
  const next = mine.filter((t) => t.status === 'todo' && t.start_date < plusDays(nextMon, 7)).slice(0, 6).map((t) => t.name);
  const pics = photos
    .filter((p) => p.job_id === job.id && p.client_visible && p.review_status === 'approved' && inWeek(localDay(p.taken_at ?? p.created_at ?? ''), mon))
    .sort((a, b) => (a.taken_at ?? a.created_at ?? '').localeCompare(b.taken_at ?? b.created_at ?? ''))
    .slice(0, MAX_PHOTOS);
  const first = (job.client_name ?? '').trim().split(/\s+|&|\band\b/)[0] || 'there';
  const doneAll = [...done, ...passed];
  return {
    job_id: job.id, week_of: mon, to: (job.client_email ?? '').trim(), client_first: first,
    subject: `Your home this week — ${weekLabel(mon)}`,
    intro: doneAll.length
      ? `Hi ${first}, here's where your home stands this week.`
      : `Hi ${first}, here's a quick update on your home this week.`,
    done: doneAll, working, next, photo_ids: pics.map((p) => p.id),
    quiet: !doneAll.length && !working.length && !pics.length,
  };
}

