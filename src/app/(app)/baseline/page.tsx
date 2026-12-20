import AssessmentView from '@/components/assessment';
export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) { return <AssessmentView kind="baseline" searchParams={searchParams} />; }
