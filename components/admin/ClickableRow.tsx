'use client'

import { useRouter } from 'next/navigation'

// Controls keep their own behaviour; the row only reacts to clicks on plain content
const INTERACTIVE = 'a, button, select, input, textarea, label, [role="dialog"]'

interface Props {
  href: string
  className?: string
  children: React.ReactNode
}

export const ClickableRow = ({ href, className, children }: Props) => {
  const router = useRouter()

  const handleClick = (e: React.MouseEvent<HTMLTableRowElement>) => {
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return
    // Modals render inside the row, so a click on their backdrop bubbles up here too
    if (document.querySelector('[aria-modal="true"]')) return
    router.push(href)
  }

  return (
    <tr className={className} onClick={handleClick}>
      {children}
    </tr>
  )
}
