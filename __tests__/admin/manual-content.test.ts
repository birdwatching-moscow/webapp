import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import path from 'path'
import { MANUAL_SECTIONS, PERMISSION_MATRIX, FAQ } from '@/lib/admin/manualContent'

const SUPERADMIN_ONLY_IDS = ['change-role', 'delete-user', 'block-superadmin', 'alert-recipients', 'alert-test-email']
const BOTH_ROLES_IDS = ['walks', 'expeditions', 'birdid', 'requests', 'team', 'users-view', 'block-user', 'resolve-payment-issue']

const rowById = (id: string) => {
  const row = PERMISSION_MATRIX.find(r => r.id === id)
  if (!row) throw new Error(`PERMISSION_MATRIX has no row "${id}"`)
  return row
}

describe('PERMISSION_MATRIX — role differences', () => {
  it.each(SUPERADMIN_ONLY_IDS)('%s is SUPERADMIN only', (id) => {
    expect(rowById(id)).toMatchObject({ admin: false, superadmin: true })
  })

  it.each(BOTH_ROLES_IDS)('%s is allowed for both roles', (id) => {
    expect(rowById(id)).toMatchObject({ admin: true, superadmin: true })
  })

  it('labels the SUPERADMIN-only rows in plain words', () => {
    expect(rowById('change-role').label).toMatch(/Изменить роль/)
    expect(rowById('delete-user').label).toMatch(/Удалить пользователя/)
    expect(rowById('block-superadmin').label).toMatch(/Заблокировать SUPERADMIN/)
  })

  it('has no row that ADMIN may do but SUPERADMIN may not', () => {
    expect(PERMISSION_MATRIX.filter(r => r.admin && !r.superadmin)).toEqual([])
  })
})

describe('PERMISSION_MATRIX — drift guard', () => {
  const superOnly = PERMISSION_MATRIX.filter(r => r.superadmin && !r.admin)

  it('lists at least the three known SUPERADMIN-only actions', () => {
    expect(superOnly.map(r => r.id)).toEqual(expect.arrayContaining(SUPERADMIN_ONLY_IDS))
  })

  it.each(superOnly.map(r => [r.id, r.source]))(
    '%s cites a source file that exists and checks isSuperAdmin',
    (_id, source) => {
      const file = path.join(process.cwd(), source)
      expect(existsSync(file)).toBe(true)
      expect(readFileSync(file, 'utf8')).toContain('isSuperAdmin')
    },
  )

  it.each(PERMISSION_MATRIX.map(r => [r.id, r.source]))('%s cites a source file that exists', (_id, source) => {
    expect(existsSync(path.join(process.cwd(), source))).toBe(true)
  })
})

describe('MANUAL_SECTIONS', () => {
  it('has unique, anchor-safe ids', () => {
    const ids = MANUAL_SECTIONS.map(s => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9-]*$/)
  })

  it('the «Алерты» section mentions the test email button (alert-test-email SC-17)', () => {
    const alerts = MANUAL_SECTIONS.find(s => s.id === 'alerts')
    expect(alerts?.can.some(line => line.includes('тестовое письмо'))).toBe(true)
  })

  it('includes a «Вход в админку» section', () => {
    expect(MANUAL_SECTIONS.map(s => s.title)).toContain('Вход в админку')
  })

  it('every section has at least one restriction («Нельзя / ограничения»)', () => {
    for (const s of MANUAL_SECTIONS) expect(s.restrictions.length, s.id).toBeGreaterThan(0)
  })
})

describe('Facts guard — values come from lib/constants.ts', () => {
  const source = readFileSync(path.join(process.cwd(), 'lib', 'admin', 'manualContent.ts'), 'utf8')

  it('imports the password minimum length and reset-link lifetime instead of hard-coding them', () => {
    expect(source).toContain('PASSWORD_MIN_LENGTH')
    expect(source).toContain('PASSWORD_RESET_TOKEN_TTL_MS')
  })
})

describe('FAQ', () => {
  it('has unique questions with non-empty answers', () => {
    const questions = FAQ.map(f => f.question)
    expect(new Set(questions).size).toBe(questions.length)
    for (const f of FAQ) expect(f.answer.trim().length, f.question).toBeGreaterThan(0)
  })
})

describe('walk emails copy (SC7)', () => {
  const allText = JSON.stringify({ MANUAL_SECTIONS, FAQ })

  it('does not mention the removed «Письма» tab or its sub-tabs', () => {
    expect(allText).not.toMatch(/«Письма»/)
    expect(allText).not.toMatch(/«При покупке»/)
  })

  it('does not claim the reminder needs a subject and text', () => {
    expect(allText).not.toMatch(/заполнены и тема, и текст/)
  })

  it('explains the reminder setting lives in «Информация в билете»', () => {
    expect(allText).toMatch(/«Информация в билете»[^"]*за сколько дней|за сколько дней[^"]*«Информация в билете»/i)
  })
})

describe('«Покупки» section — resolving payment issues (resolve-payment-issues SC-19)', () => {
  it('mentions the list and marking an issue resolved', () => {
    const orders = MANUAL_SECTIONS.find(s => s.id === 'orders')
    expect(orders?.title).toBe('Покупки')
    const text = JSON.stringify(orders)
    expect(text).not.toMatch(/«Заказы»/)
    expect(text).toMatch(/требующих проверки/)
    expect(text).toMatch(/Отметить решённым/)
  })
})

describe('«FAQ» section (admin-faq SC37)', () => {
  const section = () => MANUAL_SECTIONS.find(s => s.id === 'faq-page')
  const source = readFileSync(path.join(process.cwd(), 'lib', 'admin', 'manualContent.ts'), 'utf8')

  it('exists with its own anchor (the manual\'s own FAQ block already uses "faq")', () => {
    // Same as the nav tab: manual-nav.test.tsx requires a section titled after every tab.
    expect(section()?.title).toBe('FAQ')
  })

  it('explains adding, editing, hiding, reordering by dragging and deleting', () => {
    const text = JSON.stringify(section())
    for (const word of ['Добавить', 'Изменить', 'Скрыт', 'перетаскивая', 'Удалить']) {
      expect(text).toContain(word)
    }
  })

  it('says that changes appear on the site immediately and both fields are required', () => {
    const text = JSON.stringify(section())
    expect(text).toMatch(/сразу/)
    expect(text).toMatch(/вопрос и ответ обязательны/i)
  })

  it('states the 200 / 2000 limits, taken from lib/constants.ts', () => {
    const text = JSON.stringify(section())
    expect(text).toContain('200')
    expect(text).toContain('2000')
    expect(source).toContain('FAQ_QUESTION_MAX')
    expect(source).toContain('FAQ_ANSWER_MAX')
  })

  it('mentions the markdown syntax', () => {
    expect(JSON.stringify(section())).toMatch(/\*\*жирный\*\*/)
  })

  it('has a permission row for both roles, enforced by the FAQ API route', () => {
    expect(rowById('faq-page')).toMatchObject({
      admin: true, superadmin: true, source: 'app/api/admin/faq/route.ts',
    })
  })
})
