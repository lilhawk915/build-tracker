// The Friday build-update email. No imports, so the same file renders the preview in the app and the email on the server.

export interface FridayDraft {
  job_id: string;
  week_of: string;            // Monday of the week, YYYY-MM-DD
  to: string;
  client_first: string;
  subject: string;
  intro: string;
  done: string[];             // finished this week
  working: string[];          // under way now
  next: string[];             // starting next week
  photo_ids: string[];
  quiet: boolean;             // nothing finished, nothing under way, no photos
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The email itself. `photoSrc` turns a photo id into its <img src> (cid: when sending, a signed URL in the preview). */
export function renderEmail(d: FridayDraft, photoSrc: (id: string) => string, sign = 'Blake Bradley\nLegacy Developments\n(937) 779-2744'): { html: string; text: string } {
  const list = (title: string, items: string[]) => items.length
    ? `<h3 style="font:600 15px Georgia,serif;color:#17191C;margin:22px 0 6px">${esc(title)}</h3><ul style="margin:0;padding-left:20px">${items.map((i) => `<li style="margin:3px 0">${esc(i)}</li>`).join('')}</ul>`
    : '';
  const photos = d.photo_ids.length
    ? `<h3 style="font:600 15px Georgia,serif;color:#17191C;margin:22px 0 8px">Photos from this week</h3>` +
      d.photo_ids.map((id) => `<img src="${esc(photoSrc(id))}" alt="" width="560" style="display:block;width:100%;max-width:560px;height:auto;border-radius:6px;margin:0 0 10px">`).join('')
    : '';
  const para = (s: string) => esc(s).split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${p.replace(/\n/g, '<br>')}</p>`).join('');
  const html = `<!doctype html><html><body style="margin:0;background:#FBF8F3">
<div style="max-width:600px;margin:0 auto;padding:24px 20px;font:15px/1.5 Arial,Helvetica,sans-serif;color:#2a2d31">
<div style="font:600 12px Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#96562A;margin-bottom:14px">Legacy Developments · Build update</div>
${para(d.intro)}
${list('Finished this week', d.done)}${list('Under way now', d.working)}${list('Coming up next', d.next)}
${d.quiet ? '<p style="margin:16px 0">A quieter week on site. We\'ll have more to show you next Friday.</p>' : ''}
${photos}
<p style="margin:22px 0 0">Any questions, just reply to this email or call me.</p>
<p style="margin:12px 0 0">${esc(sign).replace(/\n/g, '<br>')}</p>
</div></body></html>`;
  const tl = (title: string, items: string[]) => items.length ? `\n${title}\n${items.map((i) => `- ${i}`).join('\n')}\n` : '';
  const text = `${d.intro}\n${tl('Finished this week', d.done)}${tl('Under way now', d.working)}${tl('Coming up next', d.next)}` +
    `${d.quiet ? "\nA quieter week on site. We'll have more to show you next Friday.\n" : ''}` +
    `${d.photo_ids.length ? `\n(${d.photo_ids.length} photo${d.photo_ids.length > 1 ? 's' : ''} from this week are in the email.)\n` : ''}` +
    `\nAny questions, just reply to this email or call me.\n\n${sign}\n`;
  return { html, text };
}
