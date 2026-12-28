// Plain ESM, no k6 imports, so Vitest can test it.

/**
 * Detail-page slugs linked from a listing page, in page order, without duplicates.
 * Only same-site links of the form href="/<section>/<slug>" count; query strings and fragments are dropped.
 * @param {string} html
 * @param {'walks' | 'expeditions'} section
 * @returns {string[]}
 */
export function discoverSlugs(html, section) {
  const pattern = new RegExp(`href=["']/${section}/([a-z0-9-]+)(?:[?#][^"']*)?["']`, 'gi')
  const slugs = []
  for (const match of String(html ?? '').matchAll(pattern)) {
    if (!slugs.includes(match[1])) slugs.push(match[1])
  }
  return slugs
}
