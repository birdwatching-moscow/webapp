import {Private} from "@/components/private/Private";
import { staticPageMetadata } from '@/lib/seo/staticPageMetadata'

export const metadata = staticPageMetadata('private')

export default function PrivatePage() {
  return <Private />
}