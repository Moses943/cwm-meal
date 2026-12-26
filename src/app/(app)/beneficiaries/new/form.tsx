'use client';
import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { NEW_FIELDS } from '@/lib/regfields';
import DocsUploader from '../docs-uploader';
import { formatNrc, nrcDigits } from '@/lib/nrc';
import { registerBeneficiary, checkNrc, type RegState } from './actions';

const YN = ({ l, n }: { l: string; n: string }) => (
  <div><label className="label" htmlFor={n}>{l}</label><select id={n} name={n} className="input" defaultValue=""><option value="">–</option><option>Yes</option><option>No</option></select></div>);
const T = ({ l, n, rows = 2 }: { l: string; n: string; rows?: number }) => (
  <div className="md:col-span-2"><label className="label" htmlFor={n}>{l}</label><textarea id={n} name={n} rows={rows} className="input" /></div>);
const Sec = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <details open className="rounded-xl border bg-white"><summary className="cursor-pointer rounded-t-xl bg-brand-light px-3 py-2 text-sm font-semibold">{t}</summary><div className="grid gap-3 p-3 md:grid-cols-2">{children}</div></details>);
const ageOf = (d: string) => { if (!d) return ''; const b = new Date(d), n = new Date(); let a = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--; return a >= 0 && a < 120 ? String(a) : ''; };
const PROGRAMMES = ['Entrepreneurship', 'Farming', 'Livestock Farming', 'Tailoring'];
const F = ({ l, n, t = 'text', req, hint }: { l: string; n: string; t?: string; req?: boolean; hint?: string }) => (
  <div><label className="label" htmlFor={n}>{l}{req && ' *'}</label><input id={n} name={n} type={t} required={req} className="input" min={t === 'number' ? 0 : undefined} />{hint && <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>}</div>);

export default function RegisterForm({ today, cohorts, me, saved, duration }: { today: string; cohorts: { id: string; name: string }[]; me: string; saved?: string; duration: string }) {
  const [state, action, pending] = useActionState<RegState, FormData>(registerBeneficiary, {});
  const [dup, setDup] = useState(false);
  const [nrc, setNrc] = useState('');
  const [dob, setDob] = useState('');
  useEffect(() => { if (state.ok?.andNew && !state.error) window.location.assign('/beneficiaries/new?saved=' + encodeURIComponent(state.ok.beneficiary_no)); }, [state]);
  if (state.ok) return (
    <div className="rounded-xl border border-green-300 bg-green-50 p-5">
      <p className="font-semibold text-green-800">Registered successfully</p>
      <p className="mt-1 text-2xl font-bold">{state.ok.beneficiary_no}</p>
      {state.ok.enrolled && <p className="mt-1 text-sm text-green-800">Enrolled in the programme. No approval was needed.</p>}
      {state.error && <p className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">{state.error}</p>}
      {state.ok.id && <div className="mt-4 rounded-lg border bg-white p-3"><p className="mb-2 text-sm font-semibold">Add documents now (photograph, NRC copy, forms)</p><DocsUploader ben={state.ok.id} me={me} /></div>}
      <div className="mt-4 flex flex-wrap gap-2 print:hidden">{state.ok.id && <Link href={`/beneficiaries/${state.ok.id}`} className="btn">View record</Link>}<a href="/beneficiaries/new" className="btn">Register another</a><button type="button" onClick={() => window.print()} className="rounded-md border bg-white px-3 py-1.5 text-sm">Print</button></div>
    </div>);
  return (
    <form action={action} className="space-y-4">
      {saved && <div className="rounded-lg border border-green-400 bg-green-50 p-3 text-sm font-medium text-green-900">✓ Saved as {saved}. You can register the next widow.</div>}
      {state.error && <div className={`rounded-lg border p-3 text-sm font-medium ${state.duplicate ? 'border-red-400 bg-red-50 text-red-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>{state.error}</div>}
      <p className="text-xs text-slate-500">Only the fields marked * are required. Everything else can be left empty and added later.</p>
      <Sec t="A. Personal information">
        <F l="Full name" n="full_name" req />
        {NEW_FIELDS.filter(f => f.n === 'gender' || f.n === 'marital_status').map(f => <div key={f.n}><label className="label" htmlFor={f.n}>{f.l}</label><select id={f.n} name={f.n} className="input" defaultValue=""><option value="">–</option>{f.opts!.map(o => <option key={o}>{o}</option>)}</select></div>)}
        <div>
          <label className="label" htmlFor="nrc">NRC number *</label>
          <input id="nrc" name="nrc" required inputMode="numeric" autoComplete="off" maxLength={11} pattern="\d{6}/\d{2}/\d" title="9 digits, like 123456/78/9" placeholder="123456/78/9"
            value={nrc} className={`input ${dup ? 'border-red-500' : ''}`}
            onChange={e => { setNrc(formatNrc(e.target.value)); setDup(false); }}
            onPaste={e => { e.preventDefault(); setNrc(formatNrc(e.clipboardData.getData('text'))); setDup(false); }}
            onBlur={async e => { const v = formatNrc(e.target.value); setNrc(v); setDup(false); if (nrcDigits(v).length === 9) setDup(await checkNrc(v)); }} />
          {nrc && nrcDigits(nrc).length < 9 && <p className="mt-0.5 text-xs text-amber-700">Type 9 digits. Slashes are added for you ({nrcDigits(nrc).length} of 9).</p>}
          {dup && <p className="mt-0.5 text-xs font-medium text-red-600">This NRC is already registered. You will not be able to save.</p>}
        </div>
        <div><label className="label" htmlFor="date_of_birth">Date of birth</label><input id="date_of_birth" name="date_of_birth" type="date" max={today} className="input" value={dob} onChange={e => setDob(e.target.value)} /></div>
        <div><label className="label" htmlFor="approx_age">Age {dob ? '(worked out automatically)' : '(if date of birth is not known)'}</label><input id="approx_age" name="approx_age" type="number" min="15" max="120" className="input" value={dob ? ageOf(dob) : undefined} readOnly={!!dob} key={dob ? 'auto' : 'manual'} /></div>
        <div className="md:col-span-2"><label className="label" htmlFor="address">Residential address</label><input id="address" name="address" className="input" /></div>
        <F l="Province" n="province" req /><F l="District" n="district" req /><F l="Community" n="community" req />
        <F l="Phone number 1" n="phone" t="tel" /><F l="Phone number 2" n="phone2" t="tel" /><F l="Alternative contact" n="alt_contact" t="tel" />
        <F l="Number of children" n="number_of_children" t="number" /><F l="Number of dependants" n="number_of_dependants" t="number" /><F l="Household size" n="household_size" t="number" />
        <div><label className="label" htmlFor="household_economic_status">Household economic status</label><select id="household_economic_status" name="household_economic_status" className="input" defaultValue=""><option value="">–</option>{NEW_FIELDS.find(f => f.n === 'household_economic_status')!.opts!.map(o => <option key={o}>{o}</option>)}</select></div>
        <F l="Next of kin" n="next_of_kin" /><F l="Next of kin contact" n="next_of_kin_contact" t="tel" />
        <div><label className="label" htmlFor="registration_date">Registration date</label><input id="registration_date" name="registration_date" type="date" defaultValue={today} max={today} className="input" /></div>
      </Sec>
      <Sec t="B. Education background">
        <div><label className="label" htmlFor="education_background">Education level</label><select id="education_background" name="education_background" className="input" defaultValue=""><option value="">–</option>{['No formal education', 'Primary', 'Junior secondary', 'Senior secondary', 'Certificate', 'Diploma', 'Degree', 'Other'].map(o => <option key={o}>{o}</option>)}</select></div>
        <F l="Highest qualification" n="highest_qualification" />
        <div><label className="label" htmlFor="literacy">Literacy level</label><select id="literacy" name="literacy" className="input" defaultValue=""><option value="">–</option>{['Can read and write', 'Can read only', 'Cannot read or write'].map(o => <option key={o}>{o}</option>)}</select></div>
        <F l="Previous training" n="previous_training" /><F l="Existing skills" n="existing_skills" /><F l="Work experience" n="work_experience" />
        <div><label className="label" htmlFor="skills_assessment">Skills assessment</label><select id="skills_assessment" name="skills_assessment" className="input" defaultValue=""><option value="">–</option>{NEW_FIELDS.find(f => f.n === 'skills_assessment')!.opts!.map(o => <option key={o}>{o}</option>)}</select></div>
      </Sec>
      <Sec t="C. Economic and business background">
        <YN l="Currently operating a business?" n="runs_business" /><F l="Business name" n="existing_business" />
        <F l="Business type" n="business_type" /><F l="Business location" n="business_location" />
        <F l="Monthly business income (ZMW)" n="business_income" t="number" /><F l="Other income sources" n="income_sources" />
        <F l="Employment status" n="employment_status" /><YN l="Previous business experience?" n="business_experience" />
        <T l="Business challenges" n="business_challenges" /><YN l="Interested in starting a business?" n="wants_business" />
        <F l="Skills" n="skills" /><F l="Business interests" n="business_interests" />
      </Sec>
      <Sec t="D. Farming background">
        <YN l="Access to land?" n="land_access" /><YN l="Owns land?" n="owns_land" /><YN l="Currently farming?" n="farming_now" />
        <F l="Types of crops" n="crops" /><F l="Farming experience" n="farming_experience" /><YN l="Access to water?" n="water_access" />
        <T l="Farming equipment requirements" n="farming_equipment" />
      </Sec>
      <Sec t="E. Livestock background">
        <YN l="Currently keeping livestock?" n="livestock_now" /><F l="Types of livestock" n="livestock_types" />
        <F l="Previous livestock experience" n="livestock_experience" /><YN l="Access to animal shelter?" n="animal_shelter" />
        <T l="Livestock training requirements" n="livestock_training_needs" />
      </Sec>
      {!!cohorts.length && <Sec t="Enrol in the programme now (no approval needed)"><div className="md:col-span-2"><label className="label" htmlFor="cohort">Cohort</label><select id="cohort" name="cohort" className="input" defaultValue={cohorts[0].id}>{cohorts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="">Not yet: enrol later</option></select></div></Sec>}
      <Sec t="Training programmes (tick one or more)">
        <div className="md:col-span-2 grid gap-2 sm:grid-cols-2">{PROGRAMMES.map(p => <label key={p} className="flex items-center gap-2 rounded-lg border p-3 text-sm"><input type="checkbox" name="programmes" value={p} className="h-5 w-5" />{p}</label>)}</div>
      </Sec>
      <div className="rounded-xl border bg-white p-3 text-sm"><p className="font-semibold">Programme details (filled in automatically)</p><p className="text-slate-600">Programme: the cohort chosen above · Date enrolled: today · Training duration: {duration} · Status: enrolled once saved</p><p className="mt-1 text-slate-600">Registered by: you · Registration date: today. Photograph, NRC copy and forms are added right after saving.</p></div>
      <div className="flex flex-wrap gap-2 print:hidden">
        <button className="btn" name="andnew" value="0" disabled={pending || dup}>{pending ? 'Saving…' : 'Save'}</button>
        <button className="btn" name="andnew" value="1" disabled={pending || dup}>Save and New</button>
        <Link href="/beneficiaries" className="rounded-md border bg-white px-3 py-1.5 text-sm">Cancel</Link>
      </div>
    </form>);
}
