import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { JsonLd } from '@/components/JsonLd/JsonLd'

// seo-part-9, SC1: structured data as a native <script type="application/ld+json">.

const scripts = (container: HTMLElement) => container.querySelectorAll('script[type="application/ld+json"]')

describe('JsonLd', () => {
  it('renders one JSON-LD script whose content parses back to the data', () => {
    const data = { '@context': 'https://schema.org', '@type': 'Event', name: 'Птицы Царицына' }
    const { container } = render(<JsonLd data={data} />)
    expect(scripts(container)).toHaveLength(1)
    expect(JSON.parse(scripts(container)[0].innerHTML)).toEqual(data)
  })

  it('escapes < so admin text cannot close the script tag', () => {
    const data = { name: 'Утки </script><script>alert(1)</script>' }
    const { container } = render(<JsonLd data={data} />)
    const raw = scripts(container)[0].innerHTML
    expect(raw).not.toContain('<')
    expect(raw).toContain('\\u003c/script>')
    expect(JSON.parse(raw)).toEqual(data)
  })
})
