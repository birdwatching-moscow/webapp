import { FAQ } from '@/components/faq/FAQ'
import { prisma } from '@/lib/prisma'
import { FAQ_ORDER_BY } from '@/lib/faqQuery'
import { staticPageMetadata } from '@/lib/seo/staticPageMetadata'
import { buildFaqJsonLd } from '@/lib/seo/structuredData'
import { JsonLd } from '@/components/JsonLd/JsonLd'

// Admin changes call revalidatePath('/faq'), so they show at once; the hourly
// rebuild only catches edits made straight in the database.
export const revalidate = 3600

export const metadata = staticPageMetadata('faq')

export default async function FAQPage() {
  const items = await prisma.faq.findMany({
    where: { published: true },
    orderBy: FAQ_ORDER_BY,
    select: { id: true, question: true, answer: true },
  })
  const jsonLd = buildFaqJsonLd(items)
  return (
    <>
      {jsonLd && <JsonLd data={jsonLd} />}
      <FAQ items={items} />
    </>
  )
}
