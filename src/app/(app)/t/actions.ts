'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { back, friendly } from '@/lib/format';
import { tabByKey } from '@/lib/tabs';
export async function saveRecord(fd: FormData) {
  const key = String(fd.get('tab')), tab = tabByKey(key), id = String(fd.get('id') ?? '') || null, P = `/t/${key}`;
  if (!tab || tab.kind !== 'entry') back(P, 'Unknown tab.');
  const e = tab as Extract<typeof tab, { kind: 'entry' }>;
  const data: Record<string, any> = {}; let ben: string | null = null;
  for (const f of e.fields) {
    const v = String(fd.get('f_' + f.n) ?? '').trim();
    if (f.req && !v) back(id ? `${P}?edit=${id}` : P, `Please fill in: ${f.l}.`);
    if (f.t === 'ben') { ben = v || null; continue; }
    if (f.t === 'number' || f.t === 'money') { if (v && Number.isNaN(Number(v))) back(P, `${f.l} must be a number.`); if (v && Number(v) < 0) back(P, `${f.l} cannot be negative.`); data[f.n] = v === '' ? null : Number(v); }
    else if (f.t === 'yn') data[f.n] = v === 'yes' ? true : v === 'no' ? false : null;
    else data[f.n] = v || null;
  }
  const db = await supabaseServer();
  const { data: r, error } = await db.rpc('save_record', { p_module: e.module, p_tab: e.key, p_prefix: e.prefix, p_id: id, p_beneficiary: ben, p_data: data, p_unique: e.unique ? String(data[e.unique] ?? '') : null });
  if (error) back(id ? `${P}?edit=${id}` : P, friendly(error.message));
  revalidatePath(P);
  const no = (r as any)?.record_no;
  if (fd.get('next')) back(P, `Saved as ${no}. Ready for the next one.`, true);
  back(P, id ? `Updated ${no}.` : `Saved as ${no}.`, true);
}
export async function archiveRecord(fd: FormData) {
  const P = `/t/${String(fd.get('tab'))}`;
  const { error } = await (await supabaseServer()).rpc('archive_record', { p_id: String(fd.get('id')), p_reason: String(fd.get('reason') ?? '') });
  if (error) back(P, friendly(error.message));
  revalidatePath(P); back(P, 'Deleted. The record is removed from the lists and kept in the Audit Log.', true);
}
export async function openReport(fd: FormData) {
  const p = new URLSearchParams(); for (const k of ['q', 'from', 'to']) { const v = String(fd.get(k) ?? ''); if (v) p.set(k, v); }
  redirect(`/t/${String(fd.get('r'))}?${p}`);
}
