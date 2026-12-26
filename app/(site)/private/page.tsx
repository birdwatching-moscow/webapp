import {Private} from "@/components/private/Private";
import type {Metadata} from "next";
import { PAGE_TITLES } from '@/lib/seo/pageTitles'

export const metadata: Metadata = {
  title: PAGE_TITLES.private,
  description: "Бердвотчинг в Москве, экспедиции по России и за границей",
};

export default function PrivatePage() {
  return <Private />
}