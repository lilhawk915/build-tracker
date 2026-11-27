// LOCAL ONLY. Proves the Friday update end to end: a test client build, an admin sends its update through the
// send-update function, and the email lands in the local mailbox (http://127.0.0.1:54324) with the photo inline.
// Needs: npm run local:start, then npx supabase functions serve --env-file <file with SMTP_HOST=<the inbucket container IP: docker inspect supabase_inbucket_build-tracker>, SMTP_PORT=1025, SMTP_SECURE=false, SMTP_USER=...>
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const st = JSON.parse(execSync('npx supabase status -o json 2>/dev/null').toString());
if (!/^http:\/\/127\.0\.0\.1/.test(st.API_URL)) throw new Error('Refusing to run against anything but the local system.');
const svc = createClient(st.API_URL, st.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
let passed = 0; const fails = [];
const check = (name, ok, extra = '') => { if (ok) { passed++; console.log(`ok   ${name}`); } else { fails.push(name); console.log(`FAIL ${name} ${extra}`); } };

async function user(email, role) {
  await svc.from('team_invites').upsert({ email, role });
  const { data: l } = await svc.auth.admin.listUsers({ perPage: 1000 });
  let u = l.users.find((x) => x.email === email);
  if (!u) u = (await svc.auth.admin.createUser({ email, password: 'friday-test-1', email_confirm: true })).data.user;
  else await svc.auth.admin.updateUserById(u.id, { password: 'friday-test-1' });
  await svc.from('profiles').update({ role }).eq('id', u.id);
  const c = createClient(st.API_URL, st.ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: 'friday-test-1' });
  if (error) throw error;
  return c;
}
const admin = await user('friday-admin@example.com', 'admin');
const staff = await user('friday-staff@example.com', 'staff');

const today = new Date(); const iso = (d) => d.toISOString().slice(0, 10);
const { data: job, error: ej } = await admin.from('jobs').insert({ name: 'Friday Test Home', address: '9 Test Ln', job_type: 'client', status: 'active',
  client_name: 'Pat Tester', client_email: 'pat@example.com', sale_price_cents: 45000000, notes: 'SECRET NOTE' }).select().single();
if (ej) throw ej;
const { error: et } = await admin.from('tasks').insert([
  { job_id: job.id, name: 'Framing', start_date: iso(today), end_date: iso(today), status: 'done', completed_at: today.toISOString(), notes: 'owes $500' },
  { job_id: job.id, name: 'Roofing', start_date: iso(today), end_date: iso(today), status: 'in_progress', notes: '' },
]);
if (et) throw et;
const jpg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
const path = `jobs/${job.id}/photos/friday-test.jpg`;
await admin.storage.from('job-files').upload(path, jpg, { contentType: 'image/jpeg', upsert: true });
const { data: shown, error: e1 } = await admin.from('photos').insert({ job_id: job.id, file_path: path, review_status: 'approved', client_visible: true, taken_at: today.toISOString() }).select().single();
const { data: hidden, error: e2 } = await admin.from('photos').insert({ job_id: job.id, file_path: path, review_status: 'approved', client_visible: false, taken_at: today.toISOString() }).select().single();

if (e1 || e2) throw (e1 || e2);
const monday = (() => { const d = new Date(today); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); })();
const draft = { job_id: job.id, week_of: monday, to: 'pat@example.com', subject: `Friday test ${Date.now()}`, intro: 'Hi Pat, here is your week.',
  done: ['Framing'], working: ['Roofing'], next: ['Windows'], photo_ids: [shown.id, hidden.id], quiet: false };
const call = async (c, body) => {
  const { data: { session } } = await c.auth.getSession();
  const r = await fetch(`${st.API_URL}/functions/v1/send-update`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: st.ANON_KEY, Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

check('staff cannot send', (await call(staff, draft)).status === 403);
const r = await call(admin, draft);
check('admin send works', r.status === 200, JSON.stringify(r.body));
const again = await call(admin, draft);
check('second send for the same week is refused', again.status === 409);
const { data: log } = await admin.from('client_updates').select('*').eq('job_id', job.id).single();
check('logged as sent', log?.status === 'sent' && log.to_email === 'pat@example.com');
check('hidden photo dropped on the server', JSON.stringify(log?.photo_ids) === JSON.stringify([shown.id]));

await new Promise((res) => setTimeout(res, 1500));
const mp = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(draft.subject)}`)).json();
const msg = mp.messages?.[0];
check('email reached the mailbox', !!msg);
if (msg) {
  const full = await (await fetch(`http://127.0.0.1:54324/api/v1/message/${msg.ID}`)).json();
  check('from Blake', /blake@buildlegacydevelopments\.com/.test(JSON.stringify(full.From)));
  check('to the client', /pat@example\.com/.test(JSON.stringify(full.To)));
  check('has the steps', full.HTML.includes('Framing') && full.HTML.includes('Roofing') && full.HTML.includes('Windows'));
  check('photo is inline, exactly one', (full.Inline?.length ?? 0) + (full.Attachments?.length ?? 0) === 1 && full.HTML.includes(`cid:${shown.id}`));
  check('no money, notes or secrets', !/\$|SECRET|owes|450,000/.test(full.HTML + full.Text));
  console.log('mailbox message id:', msg.ID);
}

await admin.from('jobs').delete().eq('id', job.id);
await svc.storage.from('job-files').remove([path]);
console.log(`\n${passed} passed, ${fails.length} failed${fails.length ? ': ' + fails.join('; ') : ''}`);
process.exit(fails.length ? 1 : 0);
