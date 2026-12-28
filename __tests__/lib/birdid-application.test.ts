import { describe, it, expect } from 'vitest'
import { formatBirdIdMessage, birdIdFormTitle } from '@/lib/birdid-application'
import { VALID_BIRDID_APPLICATION } from '../fixtures/birdidApplication'

// birdid-application-form SC6, SC7

const EXPECTED_MESSAGE = [
  'Имейл адреса\nanna@example.com',
  'ФИО\nАнна Иванова',
  'Дата рождения\n17.05.1990',
  'Мобильный телефон\n+7 (999) 123-45-67',
  'Образование\nВысшее, МГУ, биофак',
  'Профессия\nИнженер',
  'Текущее место жительства (город)\nМосква',
  'Почему вы решили принять участие в тренинге? Опишите ваши интересы и ожидания.\nХочу научиться определять птиц по голосу',
  'Каков ваш опыт в отношении птиц? Например, бердвотчинг, фотография птиц, подкармливание птиц, волонтерство на биостанциях, участие в экспедициях и т.д. Ничего страшного, если такого опыта нет.\nДва года хожу на прогулки в парки',
  'Есть ли у вас машина, которую вы готовы использовать для логистики во время курса?\nЕсть права',
  'Какие варианты проживания вас устроят?\nГостиница, Палатка',
  'Есть ли у вас подходящий бинокль? Обычно для бердвотчинга используют бинокли 8х40.\nДа',
  'Готовы ли вы тратить хотя бы 30 минут на выполнение домашнего задания?\nДа',
  'Откуда вы узнали о курсе BirdID?\nОт друзей',
  'И последний вопрос: осознаёте ли вы, что придётся вставать в 4-5 утра, ходить по 10-15 км и проводить за этим занятием большую часть выходных? Вы точно уверены в своих силах?\nДа, уверена',
  'Если Вам хочется что-то ещё нам рассказать о себе, пишите сюда:\nЛюблю походы',
].join('\n\n')

describe('formatBirdIdMessage (SC6)', () => {
  it('lists the 16 questions in form order with their answers', () => {
    expect(formatBirdIdMessage({ ...VALID_BIRDID_APPLICATION, accommodation: ['TENT', 'HOTEL'] })).toBe(EXPECTED_MESSAGE)
  })

  it('shows choices by their Russian labels', () => {
    const msg = formatBirdIdMessage({ ...VALID_BIRDID_APPLICATION, accommodation: ['HOTEL'], car: 'NO', binoculars: 'NO', homework: 'NO' })
    expect(msg).toContain('логистики во время курса?\nНет')
    expect(msg).toContain('бинокли 8х40.\nНет')
    expect(msg).toContain('домашнего задания?\nНет')
    expect(formatBirdIdMessage({ ...VALID_BIRDID_APPLICATION, accommodation: ['HOTEL'], car: 'YES' })).toContain('логистики во время курса?\nДа')
  })

  it('joins every accommodation option in form order, whatever order they were picked in', () => {
    const msg = formatBirdIdMessage({
      ...VALID_BIRDID_APPLICATION,
      accommodation: ['ANYTHING', 'TENT', 'GUESTHOUSE_OWN_GEAR', 'GUESTHOUSE', 'HOTEL'],
    })
    expect(msg).toContain(
      'Какие варианты проживания вас устроят?\nГостиница, Гостевой домик со всеми удобствами, Гостевой домик, пенка и спальник свои, Палатка, Я самый неприхотливый на свете человек',
    )
  })

  it('has no Latin-name block (SC17)', () => {
    expect(formatBirdIdMessage({ ...VALID_BIRDID_APPLICATION, accommodation: ['HOTEL'] })).not.toContain('латиницей')
  })

  it('keeps line breaks inside a long answer', () => {
    const msg = formatBirdIdMessage({ ...VALID_BIRDID_APPLICATION, accommodation: ['HOTEL'], about: 'Первая строка\nВторая строка' })
    expect(msg.endsWith('пишите сюда:\nПервая строка\nВторая строка')).toBe(true)
  })
})

describe('birdIdFormTitle (SC7)', () => {
  it('registration open → «Запись на {title}»', () => {
    expect(birdIdFormTitle(true, 'BirdID 2027')).toBe('Запись на BirdID 2027')
  })

  it('registration closed → the waitlist title, whatever the course is called', () => {
    expect(birdIdFormTitle(false, 'BirdID 2027')).toBe('Запись в лист ожидания на следующий поток BirdID')
    expect(birdIdFormTitle(false, '')).toBe('Запись в лист ожидания на следующий поток BirdID')
  })
})
