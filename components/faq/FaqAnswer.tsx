import Markdown, { type Components, type UrlTransform } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import styles from './FAQ.module.css'

// FAQ answers are written by admins in limited markdown: paragraphs, line breaks,
// **bold**, *italic*, links and lists. Anything else is shown as plain text.
// Raw HTML is dropped entirely (skipHtml), so answers cannot inject markup.

const ALLOWED_ELEMENTS = ['p', 'br', 'strong', 'em', 'a', 'ul', 'ol', 'li']
const SAFE_LINK = /^(https?|mailto|tg|tel):/i
const EXTERNAL_LINK = /^https?:/i

/** Keeps only allow-listed link schemes; anything else (javascript:, data:, relative) becomes ''. */
const safeUrl: UrlTransform = url => (SAFE_LINK.test(url.trim()) ? url : '')

const components: Components = {
  a: ({ href, children }) => {
    if (!href) return <>{children}</>
    return EXTERNAL_LINK.test(href)
      ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
      : <a href={href}>{children}</a>
  },
}

export const FaqAnswer = ({ text }: { text: string }) => (
  <div className={styles.markdown}>
    <Markdown
      allowedElements={ALLOWED_ELEMENTS}
      unwrapDisallowed
      skipHtml
      urlTransform={safeUrl}
      remarkPlugins={[remarkBreaks]}
      components={components}
    >
      {text}
    </Markdown>
  </div>
)
