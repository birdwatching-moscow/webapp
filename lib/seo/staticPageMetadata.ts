import type { Metadata } from 'next'
import { buildPageMetadata } from '@/utils/buildPageMetadata'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'
import { PAGE_PATHS } from '@/lib/seo/pagePaths'

type StaticPage = keyof typeof PAGE_TITLES

/** Metadata of an indexed static page: its title, description, canonical path and default share image. */
export const staticPageMetadata = (page: StaticPage): Metadata =>
  buildPageMetadata({
    title: PAGE_TITLES[page],
    description: PAGE_DESCRIPTIONS[page],
    path: PAGE_PATHS[page],
  })
