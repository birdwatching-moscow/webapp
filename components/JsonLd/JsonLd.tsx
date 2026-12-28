type Props = { data: object }

/**
 * Structured data as a native <script type="application/ld+json"> (data, not code, so not next/script).
 * `<` is written as < so admin-entered text can never close the tag.
 */
export const JsonLd = ({ data }: Props) => (
  <script
    type="application/ld+json"
    dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
  />
)
