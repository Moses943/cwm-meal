import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { allWidows, label } from '@/lib/data';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, Card, Field, Pick, Empty } from '@/components/ui';
import { addTestimonial, approveTestimonial } from '../actions';
const P = '/testimonials';
export default async function Testimonials({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [widows, { data }] = await Promise.all([allWidows(db), db.from('testimonials').select('*,beneficiary:beneficiaries(beneficiary_no,full_name)').order('created_at', { ascending: false })]);
  return (<Page title="Testimonials and Success Stories"><Flash ok={sp.ok} err={sp.err} />
    {s.permissions.includes('me.manage') && <Card><form action={addTestimonial} className="space-y-2"><input type="hidden" name="_path" value={P} />
      <Field label="Widow"><Pick name="beneficiary" items={widows.map(w => ({ id: w.id, text: label(w) }))} /></Field>
      <Field label="Her story (cannot be edited after saving)"><textarea name="story" rows={4} className="input" required /></Field>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="public" /> She agreed to public sharing (her consent record must say so)</label>
      <button className="btn">Save as draft</button></form></Card>}
    <Empty n={data?.length ?? 0} text="No testimonials yet." />
    {(data ?? []).map((t: any) => <Card key={t.id}><div className="flex flex-wrap items-center justify-between gap-2"><div className="text-sm font-semibold">{t.beneficiary?.full_name} <span className="font-normal text-slate-500">· {fmtDate(t.created_at)} · {t.consent_public ? 'public consent' : 'private'}</span></div>
      <div className="flex items-center gap-2 text-xs"><span className="capitalize">{t.status}</span>{t.status === 'draft' && s.permissions.includes('report.approve') && (t.created_by !== s.id || s.role === 'project_director') &&
        <form action={approveTestimonial}><input type="hidden" name="_path" value={P} /><input type="hidden" name="id" value={t.id} /><button className="btn">Approve</button></form>}</div></div>
      <p className="mt-2 whitespace-pre-wrap text-sm">{t.story}</p></Card>)}
  </Page>);
}
