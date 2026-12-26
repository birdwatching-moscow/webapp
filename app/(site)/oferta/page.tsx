import {Offer} from "@/components/Offer";
import type {Metadata} from "next";
import { PAGE_TITLES } from '@/lib/seo/pageTitles'

export const metadata: Metadata = {
  title: PAGE_TITLES.oferta,
  description: "Бердвотчинг в Москве, экспедиции по России и за границей",
};

export default function OfferPage() {
return <Offer />;
}