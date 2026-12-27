import { fmtDate } from './format';
import type { Tab } from './tabs';
import { tabByKey } from './tabs';
export const WRITE: Record<string, string[]> = { baseline: ['me.manage'], training: ['training.manage'], performance: ['me.manage', 'training.manage'], welfare: ['finance.record', 'finance.approve', 'food.record'], accounts: ['finance.record', 'finance.approve'], budgets: ['budget.manage'], business: ['business.manage'], followups: ['me.manage', 'business.manage'], testimonials: ['me.manage', 'report.approve'], graduation: ['graduation.approve', 'me.manage'], postgrad: ['me.manage'], settings: ['settings.manage'] };
export const canWrite = (module: string, perms: string[]) => (WRITE[module] ?? ['settings.manage']).some(p => perms.includes(p));
const human = (k: string) => k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const show = (v: any): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 160);
  const s = String(v); return /^\d{4}-\d\d-\d\d(T|$)/.test(s) ? fmtDate(s) : s;
};
export type Rows = { cols: string[]; rows: string[][]; nums: number[]; raw: any[]; groups?: [string, number][] };
export type Sp = { q?: string; from?: string; to?: string };
export async function loadRows(db: any, tab: Tab, sp: Sp = {}): Promise<Rows> {
  if (tab.kind === 'entry' || tab.kind === 'records') {
    const e: any = tab.kind === 'records' ? tabByKey(tab.from) : tab;
    const { data } = await db.from('module_records').select('*,beneficiary:beneficiaries(beneficiary_no,full_name)').eq('tab', e.key).order('created_at', { ascending: false }).limit(1000);
    const hasBen = e.fields.some((f: any) => f.t === 'ben');
    const cols = ['No', ...(hasBen ? ['Widow'] : []), ...e.fields.filter((f: any) => f.t !== 'ben').map((f: any) => f.l), 'Entered'];
    let raw: any[] = data ?? [];
    if (sp.q) raw = raw.filter(r => JSON.stringify([r.record_no, r.beneficiary, r.data]).toLowerCase().includes(sp.q!.toLowerCase()));
    if (sp.from) raw = raw.filter(r => r.created_at.slice(0, 10) >= sp.from!);
    if (sp.to) raw = raw.filter(r => r.created_at.slice(0, 10) <= sp.to!);
    const rows = raw.map(r => [r.record_no, ...(hasBen ? [r.beneficiary ? `${r.beneficiary.beneficiary_no} · ${r.beneficiary.full_name}` : ''] : []), ...e.fields.filter((f: any) => f.t !== 'ben').map((f: any) => show(r.data?.[f.n])), fmtDate(r.created_at)]);
    return { cols, rows, nums: [], raw };
  }
  if (tab.kind !== 'table') return { cols: [], rows: [], nums: [], raw: [] };
  let q = db.from(tab.table).select(tab.ben ? '*,beneficiary:beneficiaries(beneficiary_no,full_name)' : '*');
  if (tab.eq) q = q.eq(tab.eq[0], tab.eq[1]);
  if (tab.inn) q = q.in(tab.inn[0], tab.inn[1]);
  if (tab.order) { if (sp.from) q = q.gte(tab.order, sp.from); if (sp.to) q = q.lte(tab.order, sp.to + 'T23:59:59'); q = q.order(tab.order, { ascending: false }); }
  const { data } = await q.limit(1000);
  let raw: any[] = data ?? [];
  if (sp.q) raw = raw.filter(r => JSON.stringify(r).toLowerCase().includes(sp.q!.toLowerCase()));
  const keys = raw.length ? Object.keys(raw[0]).filter(k => k !== 'id' && k !== 'beneficiary' && !/_id$|_by$/.test(k)) : [];
  const cols = [...(tab.ben ? ['Widow'] : []), ...keys.map(human)];
  const rows = raw.map(r => [...(tab.ben ? [r.beneficiary ? `${r.beneficiary.beneficiary_no} · ${r.beneficiary.full_name}` : ''] : []), ...keys.map(k => show(r[k]))]);
  const off = tab.ben ? 1 : 0;
  const nums = keys.map((k, i) => (raw.length && raw.every(r => r[k] === null || typeof r[k] === 'number') && raw.some(r => typeof r[k] === 'number') ? i + off : -1)).filter(i => i >= 0);
  let groups: [string, number][] | undefined;
  if (tab.group) { const m = new Map<string, number>(); for (const r of raw) { const g = show(r[tab.group]) || '(none)'; m.set(g, (m.get(g) ?? 0) + 1); } groups = [...m.entries()].sort((a, b) => b[1] - a[1]); }
  return { cols, rows, nums, raw, groups };
}
export const csv = (cols: string[], rows: string[][]) => '\uFEFF' + [cols, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
