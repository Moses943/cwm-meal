'use client';
import { useState } from 'react';
import { createLogin } from './actions';
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z\s]/g, '').trim().split(/\s+/).filter(Boolean);
export default function CreateLogin({ options }: { options: { role: string; label: string }[] }) {
  const [name, setName] = useState(''); const [login, setLogin] = useState(''); const [edited, setEdited] = useState(false);
  const suggest = (n: string) => { const w = slug(n); return w.length ? `${w.length > 1 ? w[0] + '.' + w[w.length - 1] : w[0]}@cwms.org` : ''; };
  return (<form action={createLogin} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
    <div className="min-w-40 flex-1"><label className="label">Full name</label><input name="name" value={name} onChange={e => { setName(e.target.value); if (!edited) setLogin(suggest(e.target.value)); }} className="input" required /></div>
    <div className="min-w-48 flex-1"><label className="label">Login (made from the name; you can change it)</label><input name="login" value={login} onChange={e => { setLogin(e.target.value); setEdited(true); }} className="input" required placeholder="first.last@cwms.org" /></div>
    <div><label className="label">Position</label><select name="role" className="input" required defaultValue=""><option value="" disabled>Choose…</option>{options.map(r => <option key={r.role} value={r.role}>{r.label}</option>)}</select></div>
    <button className="btn">Create login</button>
    <p className="w-full text-[11px] text-slate-500">The system creates the account at once with the default password. Only you, the Director, can change anyone's password.</p></form>);
}
