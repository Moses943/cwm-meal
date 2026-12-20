import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getSettings } from '@/lib/data';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, Card, Field, FormBar } from '@/components/ui';
import { saveSettings, saveCohort, addCohort } from '../actions';
const P = '/settings';
export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [st, { data: cohorts }] = await Promise.all([getSettings(db), db.from('programme_cohorts').select('*').order('start_date', { ascending: false })]);
  const can = s.permissions.includes('settings.manage');
  return (<Page title="System Settings"><Flash ok={sp.ok} err={sp.err} />
    {!can && <p className="text-sm text-amber-700">Only the Project Director or an Administrator can change settings. You can view them here.</p>}
    <Card><h2 className="mb-2 font-semibold">Targets and support amount</h2>
      <form action={saveSettings} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"><input type="hidden" name="_path" value={P} />
        <Field label="Monthly support per widow (ZMW)"><input type="number" min="0" name="monthly_support_zmw" defaultValue={st.monthly_support_zmw} disabled={!can} className="input" /></Field>
        <Field label="Attendance target (%)"><input type="number" min="0" max="100" name="target_attendance_rate" defaultValue={st.target_attendance_rate} disabled={!can} className="input" /></Field>
        <Field label="Graduation target (%)"><input type="number" min="0" max="100" name="target_graduation_rate" defaultValue={st.target_graduation_rate} disabled={!can} className="input" /></Field>
        <Field label="Running business target (%)"><input type="number" min="0" max="100" name="target_business_rate" defaultValue={st.target_business_rate} disabled={!can} className="input" /></Field>
        <Field label="Income increase target (%)"><input type="number" min="0" name="target_income_increase_pct" defaultValue={st.target_income_increase_pct} disabled={!can} className="input" /></Field>
        {can && <button className="btn self-end">Save targets</button>}</form></Card>
    <h2 className="font-semibold">Cohorts and widow targets</h2>
    {(cohorts ?? []).map(c => <Card key={c.id}><form action={saveCohort} className="flex flex-wrap items-end gap-2"><input type="hidden" name="_path" value={P} /><input type="hidden" name="id" value={c.id} />
      <div className="min-w-32 flex-1"><div className="font-semibold">{c.name}</div><div className="text-xs text-slate-500">{fmtDate(c.start_date)} – {fmtDate(c.end_date)}</div></div>
      <Field label="Target widows"><input type="number" min="1" name="target" defaultValue={c.target_beneficiaries} disabled={!can} className="input w-24" /></Field>
      <Field label="Support (ZMW/month)"><input type="number" min="0" name="support" defaultValue={c.monthly_support_zmw} disabled={!can} className="input w-28" /></Field>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="active" defaultChecked={c.is_active} disabled={!can} /> Active</label>
      {can && <button className="btn">Save</button>}</form></Card>)}
    {can && <FormBar action={addCohort} path={P} button="Create cohort"><Field label="Cohort name"><input name="name" className="input" placeholder="Cohort 2" required /></Field>
      <Field label="Start date"><input type="date" name="start" className="input" required /></Field><Field label="Target widows"><input type="number" min="1" name="target" defaultValue={20} className="input w-24" /></Field></FormBar>}
  </Page>);
}
