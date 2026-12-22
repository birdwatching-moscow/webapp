import type { MetadataRoute } from 'next'

const PROD_URL = 'https://birdwatching.moscow'

const isProduction = process.env.APP_URL === PROD_URL

export default function robots(): MetadataRoute.Robots {
  if (!isProduction) {
    return {
      rules: { userAgent: '*', disallow: '/' },
    }
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // No trailing slashes: '/admin/' would leave '/admin' itself crawlable.
        // The reset-password path is deliberately absent — listing it would reveal it.
        disallow: [
          '/admin',
          '/api/',
          '/cart',
          '/checkout',
          '/tickets/',
          '/profile',
          '/login',
          '/register',
          '/dev/',
        ],
      },
    ],
    sitemap: `${PROD_URL}/sitemap.xml`,
  }
}
