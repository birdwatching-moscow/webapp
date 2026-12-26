import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'
import { BookPage } from '@/components/BookPage/BookPage'

export const revalidate = 3600

export const metadata: Metadata = {
  title: PAGE_TITLES.book,
  description: PAGE_DESCRIPTIONS.book,
}

export default function Page() {
  return <BookPage />
}
