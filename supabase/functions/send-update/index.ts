// Admin-only. Sends one approved Friday build update to the client from Blake's Gmail, then logs it.
// Secrets (Supabase > Edge Functions > Secrets): SMTP_USER = blake@buildlegacydevelopments.com,
// SMTP_PASS = a Google app password for that account. Port 465 (Supabase blocks 25 and 587).
// Local testing points SMTP_HOST/SMTP_PORT/SMTP_SECURE at the local mailbox instead.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import nodemailer from 'npm:nodemailer@6.9.16';
import { renderEmail, type FridayDraft } from '../_shared/fridayEmail.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 200)).slice(0, 30) : []);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who } = await admin.auth.getUser(token);
  if (!who?.user) return reply(401, { error: 'Sign in first.' });
  const { data: me } = await admin.from('profiles').select('role').eq('id', who.user.id).single();
  if (me?.role !== 'admin') return reply(403, { error: 'Only an admin can send client updates.' });

  const user = Deno.env.get('SMTP_USER') ?? '', pass = Deno.env.get('SMTP_PASS') ?? '';
  const host = Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com';
  if (!user || (host === 'smtp.gmail.com' && !pass)) return reply(503, { error: "Sending isn't set up yet: Blake's Gmail app password still needs to be added." });

  const b = await req.json().catch(() => ({}));
  const d: FridayDraft = {
    job_id: String(b.job_id ?? ''), week_of: String(b.week_of ?? ''), to: String(b.to ?? '').trim(), client_first: '',
    subject: String(b.subject ?? '').slice(0, 200), intro: String(b.intro ?? '').slice(0, 5000),
    done: list(b.done), working: list(b.working), next: list(b.next), photo_ids: list(b.photo_ids).slice(0, 12), quiet: !!b.quiet,
  };
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(d.to)) return reply(400, { error: 'That email address doesn\'t look right.' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.week_of) || !d.subject.trim()) return reply(400, { error: 'The update is missing its week or subject.' });
  const { data: job } = await admin.from('jobs').select('id, name').eq('id', d.job_id).maybeSingle();
  if (!job) return reply(404, { error: 'That job no longer exists.' });
  const { data: done } = await admin.from('client_updates').select('status').eq('job_id', d.job_id).eq('week_of', d.week_of).maybeSingle();
  if (done) return reply(409, { error: `This week's update was already ${done.status}.` });

  // photos: only this job's approved, client-visible ones, whatever the browser sent
  const atts: { filename: string; content: Uint8Array; cid: string; contentType: string }[] = [];
  if (d.photo_ids.length) {
    const { data: ps } = await admin.from('photos').select('id, file_path, client_visible, review_status, job_id').in('id', d.photo_ids);
    const ok = new Map((ps ?? []).filter((p) => p.job_id === d.job_id && p.client_visible && p.review_status === 'approved').map((p) => [p.id, p]));
    d.photo_ids = d.photo_ids.filter((id) => ok.has(id));
    for (const [i, id] of d.photo_ids.entries()) {
      const { data: blob, error } = await admin.storage.from('job-files').download(ok.get(id)!.file_path);
      if (error || !blob) return reply(500, { error: 'A photo could not be read. Take it off and try again.' });
      atts.push({ filename: `photo-${i + 1}.jpg`, content: new Uint8Array(await blob.arrayBuffer()), cid: id, contentType: blob.type || 'image/jpeg' });
    }
  }

  const { html, text } = renderEmail(d, (id) => `cid:${id}`);
  const port = Number(Deno.env.get('SMTP_PORT') ?? 465);
  const mail = nodemailer.createTransport({ host, port, secure: (Deno.env.get('SMTP_SECURE') ?? 'true') !== 'false', auth: pass ? { user, pass } : undefined });
  const from = `"${Deno.env.get('SMTP_FROM_NAME') ?? 'Blake Bradley'}" <${user}>`;
  try {
    await mail.sendMail({ from, replyTo: user, to: d.to, subject: d.subject, text, html, attachments: atts });
  } catch (e) {
    return reply(502, { error: 'Gmail refused the email: ' + (e as Error).message });
  }
  const { error: logErr } = await admin.from('client_updates').insert({
    job_id: d.job_id, week_of: d.week_of, status: 'sent', to_email: d.to, subject: d.subject, body_text: text, photo_ids: d.photo_ids, acted_by: who.user.id,
  });
  if (logErr) return reply(200, { ok: true, warning: 'Sent, but it could not be logged: ' + logErr.message });
  return reply(200, { ok: true });
});
