'use client';
import { useActionState, useState } from 'react';
import { formatNrc, nrcDigits } from '@/lib/nrc';
import { registerBeneficiary, checkNrc, type RegState } from './actions';

const F = ({ l, n, t = 'text', req, hint }: { l: string; n: string; t?: string; req?: boolean; hint?: string }) => (
  <div><label className="label" htmlFor={n}>{l}{req && ' *'}</label><input id={n} name={n} type={t} required={req} className="input" min={t === 'number' ? 0 : undefined} />{hint && <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>}</div>);

export default function RegisterForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState<RegState, FormData>(registerBeneficiary, {});
  const [dup, setDup] = useState(false);
  const [nrc, setNrc] = useState('');
  if (state.ok) return (
    <div className="rounded-xl border border-green-300 bg-green-50 p-5">
      <p className="font-semibold text-green-800">Registered successfully</p>
      <p className="mt-1 text-2xl font-bold">{state.ok.beneficiary_no}</p>
      <a href="/beneficiaries/new" className="btn mt-3 inline-block">Register another</a>
    </div>);
  return (
    <form action={action} className="space-y-6">
      {state.error && <div className={`rounded-lg border p-3 text-sm font-medium ${state.duplicate ? 'border-red-400 bg-red-50 text-red-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>{state.error}</div>}
      <section className="grid gap-3 md:grid-cols-2">
        <F l="Full name" n="full_name" req />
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
        <F l="Date of birth" n="date_of_birth" t="date" /><F l="Or approximate age" n="approx_age" t="number" hint="Date of birth or age is required" />
        <F l="Phone number" n="phone" t="tel" /><F l="Alternative contact" n="alt_contact" t="tel" />
        <F l="Province" n="province" req /><F l="District" n="district" req /><F l="Community" n="community" req />
        <F l="Registration date" n="registration_date" t="date" />
      </section>
      <section className="grid gap-3 md:grid-cols-3">
        <F l="Number of children" n="number_of_children" t="number" /><F l="Number of dependants" n="number_of_dependants" t="number" /><F l="Household size" n="household_size" t="number" />
      </section>
      <section className="grid gap-3 md:grid-cols-2">
        <F l="Educational background" n="education_background" /><F l="Employment status" n="employment_status" />
        <F l="Existing income sources" n="income_sources" /><F l="Existing business" n="existing_business" />
        <F l="Skills" n="skills" /><F l="Business interests" n="business_interests" />
      </section>
      <button className="btn" disabled={pending || dup}>{pending ? 'Saving…' : 'Register widow'}</button>
    </form>);
}
