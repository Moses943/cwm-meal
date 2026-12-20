import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fmtDate } from '@/lib/format';
import { Page, Table, Td, Empty } from '@/components/ui';
export default async function Certificates() {
  await requireSession(); const db = await supabaseServer();
  const { data } = await db.from('graduations').select('id,certificate_no,graduation_date,beneficiary:beneficiaries(beneficiary_no,full_name),cohort:programme_cohorts(name)').eq('status', 'approved').order('graduation_date', { ascending: false });
  return (<Page title="Certificates"><Empty n={data?.length ?? 0} text="No certificates yet. A certificate is issued when the Project Director approves a graduation." />
    {!!data?.length && <Table head={['Certificate', 'Widow', 'Cohort', 'Date', '']}>{data.map((g: any) => <tr key={g.id}><Td>{g.certificate_no}</Td><Td>{g.beneficiary?.full_name}</Td><Td>{g.cohort?.name}</Td><Td>{fmtDate(g.graduation_date)}</Td><Td><Link className="text-brand underline" href={`/certificates/${g.id}`}>Open and print</Link></Td></tr>)}</Table>}</Page>);
}
