import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import path from 'path'
import { FAQ, MANUAL_SECTIONS } from '@/lib/admin/manualContent'
import {
  LOGIN_CODE_LENGTH,
  LOGIN_CODE_MAX_ATTEMPTS,
  LOGIN_CODE_TTL_MS,
  PAYMENT_HOLD_MINUTES,
} from '@/lib/constants'
import { DEFAULT_REMINDER_DAYS } from '@/lib/reminders/reminderDays'

// The former docs/manager-guide.ru.md now lives in the admin manual (/admin/help).

const MS_PER_MINUTE = 60_000
const ROOT = process.cwd()

const sectionText = (id: string) => {
  const section = MANUAL_SECTIONS.find(s => s.id === id)
  if (!section) throw new Error(`MANUAL_SECTIONS has no section "${id}"`)
  return JSON.stringify(section)
}

const faqAnswer = (question: RegExp) => {
  const item = FAQ.find(f => question.test(f.question))
  if (!item) throw new Error(`FAQ has no question matching ${question}`)
  return item.answer
}

describe('«Как устроен сайт» section', () => {
  it('is the first section, titled «Как устроен сайт»', () => {
    expect(MANUAL_SECTIONS[0]).toMatchObject({ id: 'site', title: 'Как устроен сайт' })
  })

  it('explains what is bought online and what goes through a request', () => {
    const text = sectionText('site')
    expect(text).toMatch(/купить на сайте/i)
    expect(text).toMatch(/Экспедиции/)
    expect(text).toMatch(/«Заявки»/)
    expect(text).toMatch(/BirdID/)
    expect(text).toMatch(/сертификат/i)
  })

  it('describes the purchase: seat hold length from the code, confirmation email, reminder', () => {
    const text = sectionText('site')
    expect(text).toContain(`${PAYMENT_HOLD_MINUTES} минут`)
    expect(text).toMatch(/письмо/)
    expect(text).toMatch(/напоминани/)
  })

  it('lists what the site does by itself: reconciliation, digest, backups, monitoring', () => {
    const text = sectionText('site')
    expect(text).toMatch(/каждые 10 минут/i)
    expect(text).toMatch(/9:00/)
    expect(text).toMatch(/резервн/i)
    expect(text).toMatch(/BetterStack/)
  })

  it('states the certificate refund rule', () => {
    const text = sectionText('site')
    expect(text).toMatch(/вернуть/)
    expect(text).toMatch(/остат/)
    expect(text).toMatch(/после окончания срока/)
  })

  it('states that card numbers never reach the site', () => {
    expect(sectionText('site')).toMatch(/Номера карт/)
  })
})

describe('«Работа с разработчиками» section', () => {
  it('is the last section', () => {
    expect(MANUAL_SECTIONS.at(-1)).toMatchObject({ id: 'developers', title: 'Работа с разработчиками' })
  })

  it('explains the test site and that production is updated by hand', () => {
    const text = sectionText('developers')
    expect(text).toMatch(/тестов\S* сайт/i)
    expect(text).toMatch(/вручную/)
  })

  it('shows how to describe a request to developers', () => {
    const text = sectionText('developers')
    for (const part of ['Как', 'я хочу', 'чтобы', 'Готово, когда']) expect(text).toContain(part)
  })

  it('explains the words developers use', () => {
    const text = sectionText('developers')
    for (const word of ['Staging', 'Деплой', 'Бэкап', 'Спецификация']) expect(text).toContain(word)
  })
})

describe('FAQ — answers for customers', () => {
  it('login code: length, lifetime and attempts come from the code settings', () => {
    const answer = faqAnswer(/код/i)
    expect(answer).toContain(`${LOGIN_CODE_LENGTH} цифр`)
    expect(answer).toContain(`${LOGIN_CODE_TTL_MS / MS_PER_MINUTE} минут`)
    expect(answer).toContain(`${LOGIN_CODE_MAX_ATTEMPTS} неверных попыток`)
  })

  it('lost access to email: only a developer can change it', () => {
    expect(faqAnswer(/почт/i)).toMatch(/разработчик/)
  })

  it('no ticket after payment: the site re-checks the payment, then «Покупки»', () => {
    const answer = faqAnswer(/билет/i)
    expect(answer).toMatch(/перепроверит/)
    expect(answer).toMatch(/«Покупки»/)
  })

  it('seats disappeared: the hold length comes from the code settings', () => {
    expect(faqAnswer(/мест/i)).toContain(`${PAYMENT_HOLD_MINUTES} минут`)
  })

  it('the manual takes these values from lib/constants.ts instead of hard-coding them', () => {
    const source = readFileSync(path.join(ROOT, 'lib', 'admin', 'manualContent.ts'), 'utf8')
    for (const name of ['LOGIN_CODE_LENGTH', 'LOGIN_CODE_TTL_MS', 'LOGIN_CODE_MAX_ATTEMPTS', 'PAYMENT_HOLD_MINUTES']) {
      expect(source).toContain(name)
    }
  })
})

describe('manual matches the code (review 2026-12-15)', () => {
  it('reminder: always sent, default taken from the code (no «if a reminder is set»)', () => {
    const text = sectionText('site')
    expect(text).not.toMatch(/если у прогулки выбрано/)
    expect(text).toContain(`по умолчанию — за ${DEFAULT_REMINDER_DAYS}`)
  })

  it('walks: explains ticket types — name, price, seats, at least one', () => {
    const text = sectionText('walks')
    expect(text).toMatch(/тип\S* билетов/i)
    expect(text).toMatch(/хотя бы один/)
  })

  it('walks: seats cannot go below the tickets already sold', () => {
    expect(sectionText('walks')).toMatch(/меньше, чем уже продано/)
  })

  it('expeditions: the «Будем искать» gallery needs 1 to 3 photos', () => {
    expect(sectionText('expeditions')).toMatch(/«Будем искать»[^"]*от 1 до 3/)
  })

  it('expeditions: each «Будем искать» photo needs the bird species and the photographer', () => {
    const text = sectionText('expeditions')
    expect(text).toMatch(/вид птицы/i)
    expect(text).toMatch(/автор\S* фото/i)
  })

  it.each(['walks', 'expeditions'])('%s: explains the «Что на фото» cover description', (id) => {
    expect(sectionText(id)).toMatch(/«Что на фото»/)
  })
})

describe('dev/roadmap.md is gone', () => {
  it('the file no longer exists', () => {
    expect(existsSync(path.join(ROOT, 'dev', 'roadmap.md'))).toBe(false)
  })

  it.each(['README.md', 'CLAUDE.md', 'docs/developer-guide.en.md', 'docs/developer-guide.ru.md', 'dev/infrastructure.md'])(
    '%s does not link to it',
    (file) => {
      expect(readFileSync(path.join(ROOT, file), 'utf8')).not.toContain('roadmap')
    },
  )
})

describe('docs/manager-guide.ru.md is gone', () => {
  it('the file no longer exists', () => {
    expect(existsSync(path.join(ROOT, 'docs', 'manager-guide.ru.md'))).toBe(false)
  })

  it.each(['README.md', 'docs/developer-guide.en.md', 'docs/developer-guide.ru.md'])(
    '%s does not link to it and points to /admin/help instead',
    (file) => {
      const text = readFileSync(path.join(ROOT, file), 'utf8')
      expect(text).not.toContain('manager-guide')
      expect(text).toContain('/admin/help')
    },
  )
})
