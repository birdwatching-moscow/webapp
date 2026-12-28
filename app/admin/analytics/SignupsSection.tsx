import type { AnalyticsData, Granularity } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import { BucketTable } from './BucketTable'
import { StatList } from './StatList'

interface Props {
  signups: AnalyticsData['signups']
  granularity: Granularity
}

export const SignupsSection = ({ signups, granularity }: Props) => (
  <AnalyticsSection id="signups" title="Новые пользователи" isEmpty={signups.total === 0}>
    <StatList items={[{ label: 'Всего', value: signups.total }]} />
    <BucketTable rows={signups.byBucket} granularity={granularity} valueLabel="Регистраций" kind="count" />
  </AnalyticsSection>
)
