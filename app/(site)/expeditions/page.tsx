import {Expeditions} from "@/components/expeditions/Expeditions";
import { staticPageMetadata } from '@/lib/seo/staticPageMetadata'

export const metadata = staticPageMetadata('expeditions')

export default function ExpeditionsPage() {
  return <Expeditions />
}