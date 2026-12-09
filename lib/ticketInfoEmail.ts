/**
 * Renders admin-written «Информация в билете» text for emails.
 * Supports only `[text](url)` links; everything else is plain text.
 */

const LINK_PATTERN = /\[([^\]\n]*)\]\(([^)\s]*)\)/g
const SAFE_URL = /^https?:\/\//i

/** Escape a string for safe insertion into HTML text or a double-quoted attribute. */
export const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const normaliseNewlines = (s: string): string => s.replace(/\r\n?/g, '\n')

type Part = { kind: 'text'; value: string } | { kind: 'link'; text: string; url: string }

const parse = (input: string): Part[] => {
  const parts: Part[] = []
  let last = 0
  for (const m of input.matchAll(LINK_PATTERN)) {
    const [whole, text, url] = m
    const start = m.index ?? 0
    if (!SAFE_URL.test(url)) continue
    if (start > last) parts.push({ kind: 'text', value: input.slice(last, start) })
    parts.push({ kind: 'link', text, url })
    last = start + whole.length
  }
  if (last < input.length) parts.push({ kind: 'text', value: input.slice(last) })
  return parts
}

export const ticketInfoToHtml = (input: string): string =>
  parse(normaliseNewlines(input))
    .map(p => p.kind === 'link'
      ? `<a href="${escapeHtml(p.url)}">${escapeHtml(p.text)}</a>`
      : escapeHtml(p.value))
    .join('')
    .replace(/\n/g, '<br>')

export const ticketInfoToText = (input: string): string =>
  parse(normaliseNewlines(input))
    .map(p => p.kind === 'link' ? `${p.text} (${p.url})` : p.value)
    .join('')
