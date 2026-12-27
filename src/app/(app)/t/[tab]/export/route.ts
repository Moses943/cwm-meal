import { supabaseServer } from '@/lib/supabase/server';
import { tabByKey } from '@/lib/tabs';
import { loadRows, csv } from '@/lib/tabdata';
export async function GET(req: Request, { params }: { params: Promise<{ tab: string }> }) {
  const db = await supabaseServer(); const { data: { user } } = await db.auth.getUser();
  if (!user) return new Response('Sign in first', { status: 401 });
  const tab = tabByKey((await params).tab); if (!tab) return new Response('Not found', { status: 404 });
  const u = new URL(req.url); const r = await loadRows(db, tab, { q: u.searchParams.get('q') ?? undefined, from: u.searchParams.get('from') ?? undefined, to: u.searchParams.get('to') ?? undefined });
  return new Response(csv(r.cols, r.rows), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${tab.key}.csv"` } });
}
