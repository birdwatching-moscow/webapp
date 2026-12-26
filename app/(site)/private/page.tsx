import {Private} from "@/components/private/Private";
import type {Metadata} from "next";
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'

export const metadata: Metadata = {
  title: PAGE_TITLES.private,
  description: PAGE_DESCRIPTIONS.private,
};

export default function PrivatePage() {
  return <Private />
}