import {Offer} from "@/components/Offer";
import type {Metadata} from "next";
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'

export const metadata: Metadata = {
  title: PAGE_TITLES.oferta,
  description: PAGE_DESCRIPTIONS.oferta,
};

export default function OfferPage() {
return <Offer />;
}