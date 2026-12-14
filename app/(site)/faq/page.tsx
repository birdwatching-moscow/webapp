import { FAQ } from '@/components/faq/FAQ'
import { prisma } from '@/lib/prisma'
import { FAQ_ORDER_BY } from '@/lib/faqQuery'
import type { Metadata } from 'next'

// Admin changes call revalidatePath('/faq'), so they show at once; the hourly
// rebuild only catches edits made straight in the database.
export const revalidate = 3600

export const metadata: Metadata = {
  title: 'FAQ | Birdwatching Moscow',
  description: 'Бердвотчинг в Москве, экспедиции по России и за границей',
}

export default async function FAQPage() {
  const items = await prisma.faq.findMany({
    where: { published: true },
    orderBy: FAQ_ORDER_BY,
    select: { id: true, question: true, answer: true },
  })
  return <FAQ items={items} />
}
