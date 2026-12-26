import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { BookPage } from '@/components/BookPage/BookPage'

export const revalidate = 3600

export const metadata: Metadata = {
  title: PAGE_TITLES.book,
  description: 'Бердвотчинг в Москве, экспедиции по России и за границей',
}

export default function Page() {
  return <BookPage />
}
