import {Offer} from "@/components/Offer";
import { staticPageMetadata } from '@/lib/seo/staticPageMetadata'

export const metadata = staticPageMetadata('oferta')

export default function OfferPage() {
return <Offer />;
}