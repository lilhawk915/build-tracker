import { useMemo, useState } from 'react';
import { Empty, FormModal } from '../../components/ui';
import { store, useData } from '../../data';
import { safeFileName } from '../../data/store';
import { likelyStep, mapLink, shrinkPhoto, whereAmI } from '../../data/photoPrep';
import { niceDate } from '../../domain/rules';
import type { Job, Photo } from '../../domain/types';
import { Thumb } from './LogTab';

const shotAt = (p: Photo) => p.taken_at ?? p.created_at ?? '';
const dayOf = (iso: string) => (iso ? iso.slice(0, 10) : '');
const timeOf = (iso: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');

/**
 * The job-site camera. One tap: shoot on the phone and it's saved, shrunk, time- and GPS-stamped, and tagged to
 * the step the job is on. Tap the step name under a photo to change it. Below: every approved photo as a timeline, filterable by step,
 * with the office's "client sees this" switch.
 */
export function JobPhotos({ job, photos }: { job: Job; photos: Photo[] }) {
  const { data, run, me } = useData();
  const office = me.role === 'admin' || me.role === 'staff';
  const steps = data.tasks.filter((t) => t.job_id === job.id).sort((a, b) => a.sort - b.sort);
  const stepName = (id: string | null) => steps.find((t) => t.id === id)?.name ?? '';
  const [moving, setMoving] = useState<Photo | null>(null);
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState<string>('all');   // 'all' | 'client' | task id

  /** One tap: shoot, and it's saved. Tagged to the step the job is on now; tap the step name later to change it. */
  const onPick = async (list: FileList | null) => {
    if (!list || !list.length) return;
    const files = Array.from(list);
    const where = whereAmI();          // ask now, while they're still standing on site
    const step = likelyStep(steps)?.id ?? null;
    await run(async () => {
      const fixd = await where;
      for (let i = 0; i < files.length; i++) {
        setBusy(files.length === 1 ? 'Saving photo...' : `Saving ${i + 1} of ${files.length}...`);
        const f = await shrinkPhoto(files[i]);
        const file_path = await store.upload(`${job.id}/${crypto.randomUUID()}-${safeFileName(f.name)}`, f);
        await store.insert('photos', {
          job_id: job.id, file_path, caption: '', task_id: step,
          taken_at: new Date(files[i].lastModified || Date.now()).toISOString(),
          lat: fixd?.lat ?? null, lng: fixd?.lng ?? null,
        } as never);
      }
    }, files.length === 1 ? 'Photo saved.' : `${files.length} photos saved.`);
    setBusy('');
  };

  const shown = photos.filter((p) => filter === 'all' || (filter === 'client' ? p.client_visible : p.task_id === filter));
  const days = useMemo(() => {
    const m = new Map<string, Photo[]>();
    for (const p of [...shown].sort((a, b) => shotAt(b).localeCompare(shotAt(a)))) {
      const d = dayOf(shotAt(p)); m.set(d, [...(m.get(d) ?? []), p]);
    }
    return [...m.entries()];
  }, [shown]);
  const usedSteps = steps.filter((t) => photos.some((p) => p.task_id === t.id));
  const shared = photos.filter((p) => p.client_visible).length;

  return (
    <section className="stack">
      <div className="row between">
        <h3>Photos ({photos.length})</h3>
        <label className="btn primary" style={{ fontSize: 17, padding: '12px 18px' }}>
          Take photos
          <input type="file" accept="image/*" capture="environment" multiple hidden disabled={!!busy} onChange={(e) => { onPick(e.target.files); e.target.value = ''; }} />
        </label>
      </div>
      <label className="small muted" style={{ cursor: 'pointer', alignSelf: 'flex-end' }}>
        or add from your photos
        <input type="file" accept="image/*,application/pdf" multiple hidden disabled={!!busy} onChange={(e) => { onPick(e.target.files); e.target.value = ''; }} />
      </label>
      {busy && <p className="muted small">{busy}</p>}

      {photos.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          <button className={'chip' + (filter === 'all' ? ' done' : '')} onClick={() => setFilter('all')}>All</button>
          {usedSteps.map((t) => (
            <button key={t.id} className={'chip' + (filter === t.id ? ' done' : '')} onClick={() => setFilter(t.id)}>
              {t.name} ({photos.filter((p) => p.task_id === t.id).length})
            </button>
          ))}
          {shared > 0 && <button className={'chip good' + (filter === 'client' ? ' done' : '')} onClick={() => setFilter('client')}>Client sees ({shared})</button>}
        </div>
      )}

      {photos.length === 0 ? <Empty>Take photos on site. Each one is stamped with the time and place and tied to a step on the schedule.</Empty> : (
        days.map(([d, list]) => (
          <div key={d} className="stack" style={{ gap: 6 }}>
            <b className="num small">{d ? niceDate(d) : 'Undated'}</b>
            <div className="photos">
              {list.map((p) => (
                <div className="review" key={p.id}>
                  <Thumb photo={p} />
                  <div className="small muted">
                    <button className="linkish" onClick={() => setMoving(p)} title="Change the step">{stepName(p.task_id) || 'Pick a step'}</button>
                    {timeOf(shotAt(p)) && <> · {timeOf(shotAt(p))}</>}
                    {p.lat != null && p.lng != null && <> · <a href={mapLink(p.lat, p.lng)} target="_blank" rel="noopener noreferrer">map</a></>}
                  </div>
                  {office && !/\.pdf$/i.test(p.file_path) && (
                    <label className="small row" style={{ gap: 4 }}>
                      <input type="checkbox" checked={!!p.client_visible}
                        onChange={(e) => run(() => store.update('photos', p.id, { client_visible: e.target.checked }),
                          e.target.checked ? 'The client can see this photo.' : 'Hidden from the client.')} />
                      Client sees this
                    </label>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      {moving && (
        <FormModal
          title="Which step is this photo?"
          submit="Save"
          fields={[{ key: 'task_id', label: 'Step', type: 'select', options: [{ value: '', label: 'None' }, ...steps.map((t) => ({ value: t.id, label: t.name }))] }]}
          initial={{ task_id: moving.task_id ?? '' }}
          onClose={() => setMoving(null)}
          onSave={async ({ task_id }) => {
            if (await run(() => store.update('photos', moving.id, { task_id: (task_id as string) || null }), 'Step changed.')) setMoving(null);
          }}
        />
      )}
    </section>
  );
}
