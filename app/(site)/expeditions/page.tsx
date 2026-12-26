import {Expeditions} from "@/components/expeditions/Expeditions";
import type {Metadata} from "next";
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'

export const metadata: Metadata = {
  title: PAGE_TITLES.expeditions,
  description: PAGE_DESCRIPTIONS.expeditions,
};

export default function ExpeditionsPage() {
  return <Expeditions />
}