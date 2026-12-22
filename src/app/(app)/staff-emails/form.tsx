'use client';
import { useState } from 'react';
import { suggestEmail, followsPolicy } from '@/lib/org';
import { inviteStaff } from '../users/actions';
export default function StaffEmailForm({ roles }: { roles: { role: string; label: string }[] }) {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [touched, setTouched] = useState(false);
  const shown = touched ? email : suggestEmail(name);
  return (<form action={inviteStaff} className="grid gap-3 rounded-xl border bg-white p-3 md:grid-cols-2">
    <input type="hidden" name="_to" value="/staff-emails" />
    <div><label className="label">Full name</label><input name="name" className="input" required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Mary Chanda" /></div>
    <div><label className="label">Official position</label><select name="role" className="input" required defaultValue=""><option value="" disabled>Choose…</option>{roles.map(r => <option key={r.role} value={r.role}>{r.label}</option>)}</select></div>
    <div className="md:col-span-2"><label className="label">Individual CWM email (suggested from the first name)</label>
      <input name="email" type="email" className="input" required value={shown} onChange={e => { setTouched(true); setEmail(e.target.value); }} placeholder="firstnamecwm26@gmail.com" />
      {shown && !followsPolicy(shown) && <p className="mt-1 text-xs text-amber-700">This does not follow the CWM policy (firstnamecwm26@gmail.com) and will be refused for a new person.</p>}
      <p className="mt-1 text-xs text-slate-500">Create this Gmail address first, or check that it is free. CWEMS records the address and uses it to sign the person in. It does not create the Gmail account.</p></div>
    <button className="btn md:col-span-2 md:w-fit">Register staff member</button></form>);
}
