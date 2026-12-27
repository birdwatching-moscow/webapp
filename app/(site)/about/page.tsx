import { Team } from '@/components/team/Team'
import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'

export const revalidate = 3600 // ISR: rebuild at most once per hour

export const metadata: Metadata = {
  title: PAGE_TITLES.about,
  description: PAGE_DESCRIPTIONS.about,
}

export default function AboutPage() {
  return <Team />
}