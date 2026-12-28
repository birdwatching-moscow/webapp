import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ROUTES } from '@/utils/routes'
import { ALERT_GROUPS } from '@/lib/admin/alertsContent'

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/walks' }))
// The page is now an async server component reading the viewer and the recipient list.
vi.mock('@/lib/auth', () => ({ auth: vi.fn().mockResolvedValue({ user: { id: 'me', role: 'ADMIN' } }) }))
vi.mock('@/lib/prisma', () => ({ prisma: { alertRecipient: { findMany: vi.fn().mockResolvedValue([]) } } }))
vi.mock('@/app/admin/alerts/_actions', () => ({ saveAlertRecipients: vi.fn() }))

import { AdminNav } from '@/components/admin/AdminNav'
import AdminAlertsPage from '@/app/admin/alerts/page'

const ALERTS_LABEL = 'Алерты'

const SITE_EMAILS = [
  'payment amount mismatch for order …',
  'payment … succeeded but matches no order',
  'robokassa result processing failed for invoice … / robokassa result failed validation',
  'robokassa result signature mismatch',
  'robokassa result order mismatch: invoice … / robokassa result has invalid amount: invoice …',
  'payment reconciliation failed for order … / payment reconciliation run failed',
  'Robokassa create payment failed',
  'checkout widget failed',
  'unhandled server error in …',
  'walk reminder not sent / walk reminders run failed',
  'closing finished events failed',
  'expired token cleanup failed',
  'CRON_SECRET is not set',
  'Требуют проверки: N заказов',
  '… failed (другие ошибки)',
]

// Names as they appear in BetterStack (monitor/heartbeat names and incident names → email subject).
const EXPECTED_ALERTS = [
  'prod-site / prod-walks / staging-site',
  'walk-reminders-staging / walk-reminders-prod',
  'payment-reconcile-staging / payment-reconcile-prod',
  'open-issues-digest-staging / open-issues-digest-prod',
  'token-cleanup-staging / token-cleanup-prod',
  'server-disk',
  'server-pm2',
  'server-resources',
  'db-backup-prod',
  'Error spike',
  'Admin role changed',
  'User blocked/deleted',
  'Admin password guessing',
  'Rate-limit burst',
  'Email-code anomaly',
  'Cron endpoint probing',
  'Robokassa IP not allowlisted',
  'Email sending failed',
  'Payment reconciled',
  'Browser errors spike',
  'Walk oversold',
  // «Письма от сайта»: the start of the log message, as it appears after «error in <раздел>:» in the subject.
  ...SITE_EMAILS,
]

const allAlerts = () => ALERT_GROUPS.flatMap(g => g.alerts)

describe('AdminNav — «Алерты» tab', () => {
  it('ROUTES.admin.alerts is /admin/alerts', () => {
    expect(ROUTES.admin.alerts).toBe('/admin/alerts')
  })

  it('links «Алерты» to /admin/alerts, right after «Инструкция»', () => {
    render(<AdminNav />)
    expect(screen.getByRole('link', { name: ALERTS_LABEL })).toHaveAttribute('href', '/admin/alerts')
    const labels = screen.getAllByRole('link').map(a => a.textContent?.trim() ?? '')
    expect(labels.indexOf(ALERTS_LABEL)).toBe(labels.indexOf('Инструкция') + 1)
  })
})

describe('alerts content — «Письма от сайта»', () => {
  const group = () => ALERT_GROUPS.find(g => g.id === 'site-emails')

  it('is the last group and lists the site\'s own alert emails', () => {
    expect(ALERT_GROUPS.at(-1)?.id).toBe('site-emails')
    expect(group()?.title).toBe('Письма от сайта')
    expect(group()?.alerts.map(a => a.name)).toEqual(SITE_EMAILS)
  })

  it('explains how the subject looks and how often the same error is emailed', () => {
    expect(group()?.intro).toContain('error in')
    expect(group()?.intro).toMatch(/5 минут/)
  })

  it.each([['payment amount mismatch for order …'], ['payment … succeeded but matches no order']])(
    '«%s» points to «Покупки»',
    (name) => {
      expect(group()?.alerts.find(a => a.name === name)?.action).toContain('Покупки')
    },
  )
})

describe('alerts content — mark resolved (resolve-payment-issues SC-19)', () => {
  it.each(['Walk oversold', 'payment amount mismatch for order …'])('«%s» says to mark the issue resolved', (name) => {
    expect(allAlerts().find(a => a.name === name)?.action).toMatch(/решённ/)
  })
})

describe('alerts content — mismatch emailed once (mismatch-alert-repeats SC-8)', () => {
  it('the mismatch entry says the email comes once per order', () => {
    const alert = allAlerts().find(a => a.name === 'payment amount mismatch for order …')
    expect(`${alert?.when} ${alert?.action}`).toMatch(/один раз/)
    expect(alert?.action).toContain('Покупки')
    expect(alert?.action).toMatch(/решённ/)
  })
})

describe('alerts content — order lookup hint (admin-order-lookup SC-16)', () => {
  it.each(['Payment reconciled', 'Walk oversold'])('«%s» tells the admin to look the order up in «Покупки»', (name) => {
    const alert = allAlerts().find(a => a.name === name)
    expect(alert?.action).toContain('Покупки')
  })
})

describe('alerts content — Robokassa (robokassa-payment SC46)', () => {
  it('names the payment provider as Robokassa only', () => {
    const text = JSON.stringify(ALERT_GROUPS)
    expect(text).toContain('Robokassa')
    expect(text).not.toMatch(/Kassa/)
  })

  it('the signature mismatch entry says payments stop until the passwords are fixed', () => {
    const alert = allAlerts().find(a => a.name === 'robokassa result signature mismatch')
    expect(`${alert?.when} ${alert?.action}`).toMatch(/парол/)
  })
})

describe('alerts content', () => {
  it('describes every alert that is configured', () => {
    expect(allAlerts().map(a => a.name)).toEqual(EXPECTED_ALERTS)
  })

  it('every alert says when it fires and what to do, in a few words', () => {
    for (const alert of allAlerts()) {
      expect(alert.when.trim(), alert.name).not.toBe('')
      expect(alert.action.trim(), alert.name).not.toBe('')
      expect(alert.when.length + alert.action.length, `${alert.name} is too long`).toBeLessThan(320)
    }
  })
})

describe('/admin/alerts page', () => {
  it('has one h1 «Алерты» and never skips a heading level', async () => {
    const { container } = render(await AdminAlertsPage())
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(ALERTS_LABEL)
    const levels = [...container.querySelectorAll('h1, h2, h3, h4')].map(h => Number(h.tagName[1]))
    expect(levels.filter(l => l === 1)).toHaveLength(1)
    for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeLessThanOrEqual(levels[i - 1] + 1)
  })

  it('shows every group and every alert with its description and action', async () => {
    render(await AdminAlertsPage())
    for (const group of ALERT_GROUPS) {
      expect(screen.getByRole('heading', { level: 2, name: group.title })).toBeInTheDocument()
    }
    for (const alert of allAlerts()) {
      expect(screen.getByRole('heading', { level: 3, name: alert.name })).toBeInTheDocument()
      expect(screen.getByText(alert.when)).toBeInTheDocument()
      expect(screen.getByText(alert.action)).toBeInTheDocument()
    }
  })

  it('explains who sends the emails and to acknowledge them', async () => {
    render(await AdminAlertsPage())
    expect(screen.getByText(/alerts@alerts\.betterstack\.com/)).toBeInTheDocument()
    expect(screen.getAllByText(/Acknowledge/).length).toBeGreaterThan(0)
  })
})
