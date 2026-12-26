import { Team } from '@/components/team/Team'
import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'

export const revalidate = 3600 // ISR: rebuild at most once per hour

export const metadata: Metadata = {
  title: PAGE_TITLES.about,
  description: 'Бердвотчинг в Москве, экспедиции по России и за границей',
}

export default function AboutPage() {
  return <Team />
}