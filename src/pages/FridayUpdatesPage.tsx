import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Empty } from '../components/ui';
import { store, useData } from '../data';
import { draftFor, getsUpdate, renderEmail, weekLabel, weekOf, type FridayDraft } from '../domain/fridayUpdate';
import type { ClientUpdate, Job, Photo } from '../domain/types';

/** Signed links for photo thumbnails and the preview. */
function usePhotoUrls(photos: Photo[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = photos.map((p) => p.id).join(',');
  useEffect(() => {
    let live = true;
    void Promise.all(photos.map(async (p) => [p.id, await store.fileUrl(p.file_path).catch(() => '')] as const))
      .then((pairs) => { if (live) setUrls(Object.fromEntries(pairs)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return urls;
}

/** The Friday build-update emails: one draft per client build, read and edited here, then sent from Blake or skipped. */
export function FridayUpdatesPage() {
  const { data } = useData();
  const now = new Date();
  const week = weekOf(now);
  const jobs = data.jobs.filter(getsUpdate).sort((a, b) => a.name.localeCompare(b.name));
  const acted = (j: Job) => data.client_updates.find((u) => u.job_id === j.id && u.week_of === week);
  const open = jobs.filter((j) => !acted(j));
  const history = [...data.client_updates].sort((a, b) => b.acted_at.localeCompare(a.acted_at)).slice(0, 30);

  return (
    <div className="stack">
      <div className="row between">
        <h1>Friday updates</h1>
        <span className="chip">Week of {weekLabel(week)}</span>
      </div>
      <div className="alert calm">
        Every client build that's under way gets a weekly email: what got done, what's under way, what's next, and the photos you
        marked <b>client-visible</b>. Nothing goes out until you press <b>Send</b>. It comes from Blake's email, so replies go to him.
        Money, contractor names and step notes are never in it.
      </div>
      {jobs.length === 0 && (
        <Empty>No client builds get an update yet. A job needs to be a client build (or remodel, addition, repair), marked Active, with the client's email on it.</Empty>
      )}
      {open.map((j) => <UpdateCard key={j.id} job={j} now={now} />)}
      {jobs.filter(acted).map((j) => <Done key={j.id} job={j} u={acted(j)!} />)}
      {history.length > 0 && (
        <>
          <h2>Earlier updates</h2>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Week of</th><th>Job</th><th>What happened</th><th>To</th></tr></thead>
              <tbody>
                {history.map((u) => (
                  <tr key={u.id}>
                    <td>{weekLabel(u.week_of)}</td>
                    <td><Link to={`/jobs/${u.job_id}`}>{data.jobs.find((j) => j.id === u.job_id)?.name ?? 'Deleted job'}</Link></td>
                    <td>{u.status === 'sent' ? `Sent ${new Date(u.acted_at).toLocaleString()}` : 'Skipped'}</td>
                    <td>{u.to_email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Done({ job, u }: { job: Job; u: ClientUpdate }) {
  const { run } = useData();
  return (
    <div className="panel row between">
      <div><b>{job.name}</b> · {u.status === 'sent' ? <>sent to {u.to_email} {new Date(u.acted_at).toLocaleString()}</> : 'skipped this week'}</div>
      {u.status === 'skipped' && <button className="btn tiny" onClick={() => run(() => store.remove('client_updates', u.id), 'Back on the list.')}>Undo skip</button>}
    </div>
  );
}

function ListEdit({ title, items, onChange }: { title: string; items: string[]; onChange: (v: string[]) => void }) {
  const [adding, setAdding] = useState('');
  return (
    <div className="stack tight">
      <b>{title}</b>
      {items.length === 0 && <span className="muted small">Nothing here. It won't show in the email.</span>}
      {items.map((it, i) => (
        <div key={i} className="row">
          <input value={it} onChange={(e) => onChange(items.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`${title} ${i + 1}`} style={{ flex: 1 }} />
          <button className="btn tiny" onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label="Take this off">Take off</button>
        </div>
      ))}
      <div className="row">
        <input value={adding} placeholder="Add a line" onChange={(e) => setAdding(e.target.value)} style={{ flex: 1 }}
          onKeyDown={(e) => { if (e.key === 'Enter' && adding.trim()) { onChange([...items, adding.trim()]); setAdding(''); } }} />
        <button className="btn tiny" disabled={!adding.trim()} onClick={() => { onChange([...items, adding.trim()]); setAdding(''); }}>Add</button>
      </div>
    </div>
  );
}

function UpdateCard({ job, now }: { job: Job; now: Date }) {
  const { data, run } = useData();
  const auto = useMemo(() => draftFor(job, data.tasks, data.photos, data.inspections, now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [job, data.tasks, data.photos, data.inspections]);
  const [d, setD] = useState<FridayDraft>(auto);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const photos = data.photos.filter((p) => auto.photo_ids.includes(p.id));
  const urls = usePhotoUrls(photos);
  const set = (patch: Partial<FridayDraft>) => setD((x) => ({ ...x, ...patch }));
  const html = renderEmail(d, (id) => urls[id] ?? '').html;
  const empty = !d.done.length && !d.working.length && !d.next.length && !d.photo_ids.length;

  return (
    <div className="panel stack">
      <div className="row between">
        <h2 style={{ margin: 0 }}><Link to={`/jobs/${job.id}`}>{job.name}</Link></h2>
        {auto.quiet && <span className="chip">Quiet week</span>}
      </div>
      <label>To <input type="email" value={d.to} onChange={(e) => set({ to: e.target.value })} /></label>
      <label>Subject <input value={d.subject} onChange={(e) => set({ subject: e.target.value })} /></label>
      <label>Opening (add anything personal here)
        <textarea rows={3} value={d.intro} onChange={(e) => set({ intro: e.target.value })} />
      </label>
      <div className="grid3">
        <ListEdit title="Finished this week" items={d.done} onChange={(v) => set({ done: v })} />
        <ListEdit title="Under way now" items={d.working} onChange={(v) => set({ working: v })} />
        <ListEdit title="Coming up next" items={d.next} onChange={(v) => set({ next: v })} />
      </div>
      <div className="stack tight">
        <b>Photos from this week ({d.photo_ids.length})</b>
        {photos.length === 0
          ? <span className="muted small">No client-visible photos this week. Mark photos client-visible on the job's Photos tab and they show up here.</span>
          : (
            <div className="row wrap">
              {photos.map((p) => {
                const on = d.photo_ids.includes(p.id);
                return (
                  <button key={p.id} type="button" className={`thumbpick ${on ? 'on' : ''}`} aria-pressed={on} title={on ? 'In the email. Tap to leave it out.' : 'Left out. Tap to put it back.'}
                    onClick={() => set({ photo_ids: on ? d.photo_ids.filter((x) => x !== p.id) : auto.photo_ids.filter((x) => x === p.id || d.photo_ids.includes(x)) })}>
                    {urls[p.id] ? <img src={urls[p.id]} alt={p.caption || 'Job photo'} /> : <span className="muted small">Loading…</span>}
                    <span>{on ? 'In' : 'Left out'}</span>
                  </button>
                );
              })}
            </div>
          )}
      </div>
      <div className="row">
        <button className="btn" onClick={() => setPreview((x) => !x)}>{preview ? 'Hide preview' : 'Preview the email'}</button>
        <button className="btn primary" disabled={busy || !d.to.trim()} onClick={() => {
          const msg = `Send this update to ${d.to} from Blake's email?` + (empty ? '\n\nIt has no steps and no photos, only the quiet-week note.' : '');
          if (!window.confirm(msg)) return;
          setBusy(true);
          void run(() => store.sendClientUpdate(d), `Sent to ${d.to}.`).finally(() => setBusy(false));
        }}>Send from Blake</button>
        <button className="btn" disabled={busy} onClick={() => run(() => store.insert('client_updates', {
          job_id: job.id, week_of: d.week_of, status: 'skipped', to_email: d.to, subject: d.subject,
        }), `Skipped ${job.name} this week.`)}>Skip this week</button>
      </div>
      {preview && <iframe title={`Preview for ${job.name}`} srcDoc={html} className="mailpreview" />}
    </div>
  );
}

/** For the Today page: how many client updates still need a look this week (shown Friday through Sunday). */
export function fridayUpdatesDue(jobs: Job[], updates: ClientUpdate[], now = new Date()): number {
  if (![5, 6, 0].includes(now.getDay())) return 0;
  const week = weekOf(now);
  return jobs.filter(getsUpdate).filter((j) => !updates.some((u) => u.job_id === j.id && u.week_of === week)).length;
}
