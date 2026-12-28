import { staticPageMetadata } from '@/lib/seo/staticPageMetadata'
import { BookPage } from '@/components/BookPage/BookPage'

export const revalidate = 3600

export const metadata = staticPageMetadata('book')

export default function Page() {
  return <BookPage />
}
