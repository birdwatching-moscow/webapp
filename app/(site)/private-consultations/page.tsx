import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'
import { PAGE_H1 } from '@/lib/seo/pageHeadings'
import { PageHero } from '@/components/PageHero/PageHero'
import { PrivateConsultations } from '@/components/private/PrivateConsultations'
import { PrivateRequestButton } from '@/components/private/PrivateRequestButton'
import { CONSULTATION_TOPICS } from '@/lib/private/consultations'


const INTRO = [
  'Наши эксперты — профессиональные орнитологи и опытные бёрдвотчеры — консультируют частных клиентов, организации и проекты по вопросам, связанным с бёрдвотчингом, орнитологией и птицами.',
  'Поможем спланировать самостоятельное birdwatching-путешествие, сделать территорию безопаснее и привлекательнее для птиц, разобраться с профессиональным развитием или разработать собственный проект.',
] as const

export const metadata: Metadata = {
  title: PAGE_TITLES.privateConsultations,
  description: PAGE_DESCRIPTIONS.privateConsultations,
}

export default function PrivateConsultationsPage() {
  return (
    <main className="container">
      <PageHero title={PAGE_H1.privateConsultations} description={INTRO} action={<PrivateRequestButton formType="PRIVATE_CONSULTATION" />} />
      <PrivateConsultations topics={CONSULTATION_TOPICS} />
    </main>
  )
}
