import Link from 'next/link'
import { paymentIssueParts, type IssuePart, type IssueWalk } from '@/lib/admin/paymentIssueText'
import { PAYMENT_ISSUE_HELP_ID } from '@/lib/admin/manualAnchors'
import { ROUTES } from '@/utils/routes'
import styles from '../orders.module.css'

type Props = {
  issue: string
  walks: IssueWalk[]
  /** «Что делать?» → the manual; only while the issue is still open */
  withHelp?: boolean
}

/** The walk name inside «…» becomes a link to that walk's admin page. */
const PartText = ({ part }: { part: IssuePart }) => {
  if (!part.walk) return <>{part.text}</>
  const quoted = `«${part.walk.title}»`
  const at = part.text.indexOf(quoted)
  if (at === -1) return <>{part.text}</>
  return (
    <>
      {part.text.slice(0, at)}«
      <Link href={`${ROUTES.admin.walks}/${part.walk.id}`}>{part.walk.title}</Link>
      »{part.text.slice(at + quoted.length)}
    </>
  )
}

/** A stored payment issue, in Russian, for the order page. */
export const PaymentIssueText = ({ issue, walks, withHelp = false }: Props) => (
  <p className={styles.issueText}>
    {paymentIssueParts(issue, walks).map((part, i) => (
      <span key={i}>
        {i > 0 && ' '}
        <PartText part={part} />
      </span>
    ))}
    {withHelp && (
      <>
        {' '}
        <Link href={`${ROUTES.admin.help}#${PAYMENT_ISSUE_HELP_ID}`}>Что делать?</Link>
      </>
    )}
  </p>
)
