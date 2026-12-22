import type { SupabaseClient } from '@supabase/supabase-js';
// ids of records of this table that already have a change waiting
export async function pendingIds(db: SupabaseClient, table: string): Promise<Set<string>> {
  const { data } = await db.from('change_requests').select('record_id').eq('table_name', table).eq('status', 'pending');
  return new Set((data ?? []).map((r: any) => r.record_id as string));
}
