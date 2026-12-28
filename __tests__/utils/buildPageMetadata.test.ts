import { describe, it, expect } from 'vitest'
import { buildPageMetadata, DEFAULT_SHARE_IMAGE } from '@/utils/buildPageMetadata'

// seo-part-8, SC1–4: canonical URL and Open Graph tags for every indexed page.

type OgImage = { url: string; alt?: string; width?: number; height?: number }

const TITLE = 'Вопросы и ответы о бёрдвотчинге | Birdwatching Moscow'
const DESCRIPTION = 'Ответы на частые вопросы о бёрдвотчинге.'

const firstImage = (meta: ReturnType<typeof buildPageMetadata>): OgImage => {
  const images = meta.openGraph?.images
  const list = Array.isArray(images) ? images : [images]
  return list[0] as OgImage
}

describe('buildPageMetadata', () => {
  it('sets title, description and the canonical path', () => {
    const meta = buildPageMetadata({ title: TITLE, description: DESCRIPTION, path: '/faq' })
    expect(meta.title).toBe(TITLE)
    expect(meta.description).toBe(DESCRIPTION)
    expect(meta.alternates?.canonical).toBe('/faq')
  })

  it('builds a complete Open Graph object', () => {
    const meta = buildPageMetadata({ title: TITLE, description: DESCRIPTION, path: '/faq' })
    expect(meta.openGraph).toMatchObject({
      type: 'website',
      locale: 'ru_RU',
      siteName: 'Birdwatching Moscow',
      title: TITLE,
      description: DESCRIPTION,
      url: '/faq',
    })
  })

  it('uses the 1200×630 default share image when no image is given', () => {
    const meta = buildPageMetadata({ title: TITLE, description: DESCRIPTION, path: '/faq' })
    expect(firstImage(meta)).toEqual({
      url: '/og/default.jpg',
      width: 1200,
      height: 630,
      alt: 'Участники прогулки наблюдают за птицами в бинокли',
    })
    expect(DEFAULT_SHARE_IMAGE.url).toBe('/og/default.jpg')
  })

  it('uses the given image instead of the default', () => {
    const image = { url: 'https://storage.yandexcloud.net/bucket/walks/a.jpg', alt: 'Зимородок на ветке' }
    const meta = buildPageMetadata({ title: TITLE, description: DESCRIPTION, path: '/walks/a', image })
    expect(firstImage(meta)).toEqual(image)
  })

  it('falls back to the default image when the given image URL is empty', () => {
    const meta = buildPageMetadata({
      title: TITLE,
      description: DESCRIPTION,
      path: '/walks/a',
      image: { url: '', alt: 'Зимородок на ветке' },
    })
    expect(firstImage(meta).url).toBe('/og/default.jpg')
  })

  it('asks X/Twitter for a large image card', () => {
    const meta = buildPageMetadata({ title: TITLE, description: DESCRIPTION, path: '/faq' })
    expect(meta.twitter).toMatchObject({ card: 'summary_large_image' })
  })
})
