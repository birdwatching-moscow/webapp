import type { ReactNode } from 'react'

// Order: markdown links [text](url) first, then bare URLs, then phone numbers
const TOKEN_RE = /(\[([^\]]+)\]\((https?:\/\/[^)]+)\)|\bhttps?:\/\/[^\s<>"]+|(?:\+7|8)[\s\-]?\(?\d{3}\)?[\s\-]?\d{3}[\s\-]?\d{2}[\s\-]?\d{2})/g

function toHref(token: string): string {
  if (token.startsWith('http')) return token
  const digits = token.replace(/[^\d+]/g, '').replace(/^8/, '+7')
  return `tel:${digits}`
}

/**
 * Renders a plain-text ticket info string as React nodes.
 * URLs become <a href="..."> and phone numbers become <a href="tel:...">.
 * Newlines are preserved as <br>.
 */
export function renderTicketInfoText(text: string): ReactNode {
  if (!text) return null

  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0

  TOKEN_RE.lastIndex = 0

  while ((match = TOKEN_RE.exec(text)) !== null) {
    const before = text.slice(lastIndex, match.index)
    if (before) nodes.push(...splitNewlines(before, key++))

    const full = match[0]
    if (full.startsWith('[')) {
      // Markdown link: [label](url)
      nodes.push(<a key={key++} href={match[3]} target="_blank" rel="noopener noreferrer">{match[2]}</a>)
    } else {
      nodes.push(<a key={key++} href={toHref(full)} target="_blank" rel="noopener noreferrer">{full}</a>)
    }
    lastIndex = match.index + full.length
  }

  const tail = text.slice(lastIndex)
  if (tail) nodes.push(...splitNewlines(tail, key++))

  return <>{nodes}</>
}

function splitNewlines(str: string, baseKey: number): ReactNode[] {
  return str.split('\n').flatMap((line, i, arr) =>
    i < arr.length - 1 ? [line, <br key={`${baseKey}-${i}`} />] : [line]
  )
}
