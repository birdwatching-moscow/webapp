import {Expeditions} from "@/components/expeditions/Expeditions";
import type {Metadata} from "next";
import { PAGE_TITLES } from '@/lib/seo/pageTitles'

export const metadata: Metadata = {
  title: PAGE_TITLES.expeditions,
  description: "Бердвотчинг в Москве, экспедиции по России и за границей",
};

export default function ExpeditionsPage() {
  return <Expeditions />
}