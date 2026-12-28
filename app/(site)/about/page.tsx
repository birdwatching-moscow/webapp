import { Team } from '@/components/team/Team'
import { staticPageMetadata } from '@/lib/seo/staticPageMetadata'

export const revalidate = 3600 // ISR: rebuild at most once per hour

export const metadata = staticPageMetadata('about')

export default function AboutPage() {
  return <Team />
}