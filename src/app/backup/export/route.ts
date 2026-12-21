import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
const ALLOWED = ['beneficiaries', 'enrolments', 'training_sessions', 'training_attendance', 'training_assessments', 'welfare_payments', 'food_distributions', 'assessments', 'business_plans', 'businesses', 'follow_ups', 'testimonials', 'graduations', 'post_graduation_checks', 'mobilisation_contacts', 'finance_transactions', 'budgets', 'audit_logs'];
export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get('t') ?? '';
  if (!ALLOWED.includes(t)) return new NextResponse('Unknown table', { status: 400 });
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return new NextResponse('Sign in first', { status: 401 });
  const { data: mine } = await db.rpc('my_permissions');
  let can = Array.isArray(mine) && mine.includes('settings.manage');
  if (!Array.isArray(mine)) {
    const { data: p } = await db.from('profiles').select('role').eq('id', user.id).single();
    const { data: perm } = await db.from('role_permissions').select('permission').eq('role', p?.role ?? '').eq('permission', 'settings.manage');
    can = !!perm?.length;
  }
  if (!can) return new NextResponse('Not permitted', { status: 403 });
  const { data, error } = await db.from(t).select('*').limit(50000);
  if (error) return new NextResponse(error.message, { status: 500 });
  const rows = (data ?? []) as Record<string, unknown>[];
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const esc = (v: unknown) => { const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n');
  return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="cwems-${t}-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } });
}
