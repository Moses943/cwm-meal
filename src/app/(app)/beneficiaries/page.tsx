import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { formatNrc } from '@/lib/nrc';

export default async function Beneficiaries({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireSession();
  const { q = '' } = await searchParams;
  const term = q.replace(/[%,()]/g, ' ').trim();
  const supabase = await supabaseServer();
  let query = supabase.from('beneficiaries').select('id,beneficiary_no,full_name,district,community,status,registration_date')
    .eq('is_archived', false).order('beneficiary_no').limit(200);   // RLS decides which rows this user may see
  if (term) query = query.or(`full_name.ilike.%${term}%,beneficiary_no.ilike.%${term}%,community.ilike.%${term}%,district.ilike.%${term}%`);
  const { data, error } = await query;
  // NRC is held separately; only people allowed to see it get it back (RLS). Shown in 123456/78/9 style.
  const { data: ids } = await supabase.from('beneficiary_identifiers').select('beneficiary_id,nrc_display');
  const nrcOf = new Map((ids ?? []).map((i: any) => [i.beneficiary_id, formatNrc(i.nrc_display)] as [string, string]));
  const digits = term.replace(/\D/g, '');
  const nrcHit = digits.length >= 6 ? new Set((ids ?? []).filter((i: any) => i.nrc_display.replace(/\D/g, '').startsWith(digits)).map((i: any) => i.beneficiary_id)) : null;
  let rows = data ?? [];
  if (nrcHit?.size) {
    const { data: extra } = await supabase.from('beneficiaries').select('id,beneficiary_no,full_name,district,community,status,registration_date').in('id', [...nrcHit]);
    rows = [...rows, ...(extra ?? []).filter(x => !rows.some(r => r.id === x.id))];
  }
  const fmt = (d: string) => d.split('-').reverse().join('/');   // DD/MM/YYYY
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-bold">Beneficiary Profiles</h1>
        <Link href="/beneficiaries/new" className="btn">+ Register widow</Link></div>
      <form className="flex gap-2"><input name="q" defaultValue={q} placeholder="Search name, NRC, ID, community or district" className="input max-w-md" /><button className="btn">Search</button></form>
      {error && <p className="text-sm text-red-600">Could not load records.</p>}
      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
          {['ID', 'Name', 'NRC', 'District', 'Community', 'Status', 'Registered'].map(h => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
          <tbody>{rows.map(b => (<tr key={b.id} className="border-t"><td className="px-3 py-2 font-mono text-xs">{b.beneficiary_no}</td><td className="px-3 py-2"><Link className="text-brand underline" href={`/beneficiaries/${b.id}`}>{b.full_name}</Link></td><td className="px-3 py-2 font-mono text-xs">{nrcOf.get(b.id) ?? '–'}</td>
            <td className="px-3 py-2">{b.district}</td><td className="px-3 py-2">{b.community}</td><td className="px-3 py-2 capitalize">{b.status.replace('_', ' ')}</td><td className="px-3 py-2">{fmt(b.registration_date)}</td></tr>))}
            {!rows.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">No beneficiaries found.</td></tr>}</tbody></table>
      </div>
    </div>);
}
