import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'
import { PAGE_H1 } from '@/lib/seo/pageHeadings'
import { PageHero } from '@/components/PageHero/PageHero'
import { PrivateLectures } from '@/components/private/PrivateLectures'
import { PrivateRequestButton } from '@/components/private/PrivateRequestButton'
import { PRIVATE_LECTURES } from '@/lib/private/lectures'


const INTRO = [
  'Пригласите эксперта Birdwatching Moscow провести лекцию о птицах, бёрдвотчинге и городской природе.',
  'Проводим лекции для компаний, школ, библиотек, музеев, образовательных и культурных проектов. Тему и формат можем подобрать под вашу аудиторию и задачу.',
] as const

export const metadata: Metadata = {
  title: PAGE_TITLES.privateLectures,
  description: PAGE_DESCRIPTIONS.privateLectures,
}

export default function PrivateLecturesPage() {
  return (
    <main className="container">
      <PageHero title={PAGE_H1.privateLectures} description={INTRO} action={<PrivateRequestButton formType="PRIVATE_LECTURE" />} />
      <PrivateLectures lectures={PRIVATE_LECTURES} />
    </main>
  )
}
