import DeveloperAnalytics from '@/components/analytics/DeveloperAnalytics';
import { cookies } from 'next/headers';
import { getLocalStore } from '@/lib/data';
import { readDeveloperHistory } from '@/lib/server/developer-analytics';
import { analyticsLanguage, requireAnalyticsOwner } from '@/lib/server/owner-access';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function DeveloperAnalyticsPage() {
  await requireAnalyticsOwner();
  const [history, language, jar] = await Promise.all([readDeveloperHistory(), analyticsLanguage(), cookies()]);
  const notes = getLocalStore().developerHandovers(jar.get('birge_session')?.value);
  return <DeveloperAnalytics history={history} language={language} notes={notes} />;
}
