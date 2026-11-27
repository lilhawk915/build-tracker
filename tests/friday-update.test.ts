import { describe, expect, it } from 'vitest';
import { draftFor, getsUpdate, renderEmail, weekOf } from '../src/domain/fridayUpdate';
import type { Inspection, Job, Photo, Task } from '../src/domain/types';

const FRI = new Date(2026, 10, 27, 9, 0);          // Friday Nov 27 2026
const job = (p: Partial<Job> = {}): Job => ({
  id: 'j1', name: 'Smith home', address: '1 Main', job_type: 'client', status: 'active', sale_price_cents: 45000000,
  loan_amount_cents: 0, lender: '', start_date: '2026-10-01', target_finish: null, notes: 'secret', client_name: 'Jane & Tom Smith',
  client_email: 'jane@example.com', ...p,
});
const task = (p: Partial<Task>): Task => ({
  id: Math.random().toString(), job_id: 'j1', vendor_id: 'v1', name: 'Step', start_date: '2026-11-20', end_date: '2026-11-30',
  depends_on: null, status: 'todo', notes: 'sub owes us $500', sort: 0, contact_status: 'not_contacted', ...p,
});
const photo = (p: Partial<Photo>): Photo => ({
  id: Math.random().toString(), job_id: 'j1', vendor_id: null, task_id: null, file_path: 'x.jpg', caption: '',
  review_status: 'approved', review_note: '', client_visible: true, taken_at: '2026-11-25T15:00:00Z', ...p,
});

describe('Friday update', () => {
  it('week starts Monday', () => {
    expect(weekOf(FRI)).toBe('2026-11-23');
    expect(weekOf(new Date(2026, 10, 29))).toBe('2026-11-23');   // Sunday belongs to the same week
    expect(weekOf(new Date(2026, 10, 30))).toBe('2026-11-30');
  });

  it('only client homes that are under way with an email', () => {
    expect(getsUpdate(job())).toBe(true);
    expect(getsUpdate(job({ job_type: 'spec' }))).toBe(false);
    expect(getsUpdate(job({ job_type: 'flip' }))).toBe(false);
    expect(getsUpdate(job({ job_type: 'remodel' }))).toBe(true);
    expect(getsUpdate(job({ status: 'planning' }))).toBe(false);
    expect(getsUpdate(job({ client_email: '' }))).toBe(false);
  });

  it('sorts steps into finished this week, under way, and next', () => {
    const tasks = [
      task({ name: 'Footer', status: 'done', completed_at: '2026-11-24T14:00:00Z', start_date: '2026-11-18' }),
      task({ name: 'Old step', status: 'done', completed_at: '2026-11-10T14:00:00Z', start_date: '2026-11-01' }),
      task({ name: 'Framing', status: 'in_progress', start_date: '2026-11-25' }),
      task({ name: 'Roof', status: 'todo', start_date: '2026-12-02' }),
      task({ name: 'Drywall', status: 'todo', start_date: '2027-01-15' }),
      task({ name: 'Other job', job_id: 'j2', status: 'done', completed_at: '2026-11-24T14:00:00Z' }),
    ];
    const insp = [{ id: 'i', job_id: 'j1', task_id: null, name: 'Footer', result: 'passed', scheduled_date: null, result_date: '2026-11-24', inspector: '', notes: '', vendor_id: null } as Inspection];
    const d = draftFor(job(), tasks, [], insp, FRI);
    expect(d.done).toEqual(['Footer', 'Footer inspection passed']);
    expect(d.working).toEqual(['Framing']);
    expect(d.next).toEqual(['Roof']);
    expect(d.client_first).toBe('Jane');
    expect(d.quiet).toBe(false);
  });

  it('only approved, client-visible photos from this week, capped at 8', () => {
    const ps = [
      photo({ id: 'a' }), photo({ id: 'hidden', client_visible: false }), photo({ id: 'pending', review_status: 'pending' }),
      photo({ id: 'old', taken_at: '2026-11-01T12:00:00Z' }), photo({ id: 'other', job_id: 'j2' }),
      ...Array.from({ length: 10 }, (_, i) => photo({ id: `m${i}`, taken_at: `2026-11-26T1${i}:00:00Z` })),
    ];
    const d = draftFor(job(), [], ps, [], FRI);
    expect(d.photo_ids[0]).toBe('a');
    expect(d.photo_ids).toHaveLength(8);
    expect(d.photo_ids).not.toContain('hidden');
    expect(d.photo_ids).not.toContain('pending');
    expect(d.photo_ids).not.toContain('old');
  });

  it('a quiet week says so', () => {
    const d = draftFor(job(), [task({ status: 'todo', start_date: '2027-03-01' })], [], [], FRI);
    expect(d.quiet).toBe(true);
    expect(renderEmail(d, () => '').text).toMatch(/quieter week/);
  });

  it('never carries money, notes or sub names', () => {
    const d = draftFor(job(), [task({ name: 'Framing', status: 'in_progress' })], [photo({ id: 'p' })], [], FRI);
    const { html, text } = renderEmail(d, (id) => `cid:${id}`);
    for (const s of [html, text]) {
      expect(s).not.toMatch(/\$|450,000|secret|owes/);
    }
    expect(html).toContain('cid:p');
    expect(html).toContain('Framing');
  });

  it('escapes what the office types', () => {
    const d = { ...draftFor(job(), [], [], [], FRI), intro: 'Hi <b>Jane</b>\n\nSecond paragraph' };
    const { html } = renderEmail(d, () => '');
    expect(html).toContain('Hi &lt;b&gt;Jane&lt;/b&gt;');
    expect(html).toContain('Second paragraph');
  });
});
