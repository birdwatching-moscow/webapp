import { formatDays, formatPercent } from '@/lib/admin/analytics/format'
import type { RepeatResult } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import { StatList } from './StatList'

export const RepeatSection = ({ repeat: r }: { repeat: RepeatResult }) => (
  <AnalyticsSection id="repeat" title="Повторные покупатели" isEmpty={r.buyers === 0} emptyText="Пока нет оплаченных заказов">
    <StatList items={[
      { label: 'Покупателей', value: r.buyers },
      { label: 'Повторных', value: `${r.repeat} (${formatPercent(r.share)})` },
      { label: 'Обычный промежуток между покупками', value: formatDays(r.medianGapDays) },
    ]} />
  </AnalyticsSection>
)
