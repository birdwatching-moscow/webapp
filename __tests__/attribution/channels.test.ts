import { describe, it, expect } from 'vitest'
import { resolveChannel } from '@/lib/attribution/channels'
import { UNKNOWN_CHANNEL_LABEL } from '@/lib/attribution/constants'

const ch = (source: string | null, referrerHost: string | null = null) => resolveChannel({ source, referrerHost })

describe('resolveChannel (SC-16)', () => {
  it('UTM aliases map to channels', () => {
    expect(ch('tg')).toBe('Telegram')
    expect(ch('telegram')).toBe('Telegram')
    expect(ch('vk')).toBe('ВКонтакте')
    expect(ch('vkontakte')).toBe('ВКонтакте')
    expect(ch('yandex')).toBe('Поиск')
    expect(ch('google')).toBe('Поиск')
  })

  it('UTM source wins over the referrer', () => {
    expect(ch('telegram', 'vk.com')).toBe('Telegram')
  })

  it.each([
    ['t.me', 'Telegram'],
    ['telegram.org', 'Telegram'],
    ['m.vk.com', 'ВКонтакте'],
    ['vk.ru', 'ВКонтакте'],
    ['yandex.ru', 'Поиск'],
    ['yandex.com.tr', 'Поиск'],
    ['ya.ru', 'Поиск'],
    ['google.de', 'Поиск'],
    ['www.google.com', 'Поиск'],
    ['bing.com', 'Поиск'],
  ])('referrer %s → %s', (host, label) => {
    expect(ch(null, host)).toBe(label)
  })

  it('unknown values are shown as they are', () => {
    expect(ch('podcast')).toBe('podcast')
    expect(ch('partner-ecocenter', 't.me')).toBe('partner-ecocenter')
    expect(ch(null, 'example.org')).toBe('example.org')
  })

  it('paid ads are their own row, not search', () => {
    expect(ch('yandex-ads')).toBe('yandex-ads')
  })

  it('a look-alike host is not a known channel', () => {
    expect(ch(null, 'notvk.com')).toBe('notvk.com')
    expect(ch(null, 'yandex-fake.ru')).toBe('yandex-fake.ru')
  })

  it('nothing recorded → «Прямой заход / неизвестно»', () => {
    expect(UNKNOWN_CHANNEL_LABEL).toBe('Прямой заход / неизвестно')
    expect(ch(null, null)).toBe(UNKNOWN_CHANNEL_LABEL)
  })
})
