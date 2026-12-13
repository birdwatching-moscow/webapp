import { describe, it, expect } from 'vitest'
import { faqCreateSchema, faqUpdateSchema, faqReorderSchema, FAQ_MESSAGES } from '@/lib/validation/faq'
import { FAQ_QUESTION_MAX, FAQ_ANSWER_MAX } from '@/lib/constants'

const firstMessage = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message

describe('FAQ limits', () => {
  it('question max is 200 and answer max is 2000', () => {
    expect(FAQ_QUESTION_MAX).toBe(200)
    expect(FAQ_ANSWER_MAX).toBe(2000)
  })

  it('exposes the exact Russian messages', () => {
    expect(FAQ_MESSAGES).toEqual({
      questionRequired: 'Введите вопрос',
      answerRequired: 'Введите ответ',
      questionTooLong: 'Вопрос не длиннее 200 символов',
      answerTooLong: 'Ответ не длиннее 2000 символов',
      nothingToUpdate: 'Укажите хотя бы одно поле',
      badOrder: 'Некорректный порядок',
    })
  })
})

describe('faqCreateSchema (SC1, SC2)', () => {
  it.each(['', '   ', '\n\t '])('rejects question %j with «Введите вопрос»', (question) => {
    const r = faqCreateSchema.safeParse({ question, answer: 'Ответ' })
    expect(r.success).toBe(false)
    expect(firstMessage(r)).toBe('Введите вопрос')
  })

  it.each(['', '   ', '\n\t '])('rejects answer %j with «Введите ответ»', (answer) => {
    const r = faqCreateSchema.safeParse({ question: 'Вопрос?', answer })
    expect(r.success).toBe(false)
    expect(firstMessage(r)).toBe('Введите ответ')
  })

  it('rejects a missing question or answer', () => {
    expect(faqCreateSchema.safeParse({ answer: 'Ответ' }).success).toBe(false)
    expect(faqCreateSchema.safeParse({ question: 'Вопрос?' }).success).toBe(false)
  })

  it('trims both fields and defaults published to true', () => {
    const r = faqCreateSchema.safeParse({ question: '  Вопрос?  ', answer: '\n Ответ \n' })
    expect(r.success).toBe(true)
    expect(r.data).toEqual({ question: 'Вопрос?', answer: 'Ответ', published: true })
  })

  it('keeps published: false', () => {
    expect(faqCreateSchema.parse({ question: 'В?', answer: 'О', published: false }).published).toBe(false)
  })

  it('accepts a 200-char question and rejects 201 (measured after trim)', () => {
    expect(faqCreateSchema.safeParse({ question: `  ${'в'.repeat(200)}  `, answer: 'О' }).success).toBe(true)
    const r = faqCreateSchema.safeParse({ question: 'в'.repeat(201), answer: 'О' })
    expect(r.success).toBe(false)
    expect(firstMessage(r)).toBe('Вопрос не длиннее 200 символов')
  })

  it('accepts a 2000-char answer and rejects 2001 (measured after trim)', () => {
    expect(faqCreateSchema.safeParse({ question: 'В?', answer: ` ${'о'.repeat(2000)} ` }).success).toBe(true)
    const r = faqCreateSchema.safeParse({ question: 'В?', answer: 'о'.repeat(2001) })
    expect(r.success).toBe(false)
    expect(firstMessage(r)).toBe('Ответ не длиннее 2000 символов')
  })
})

describe('faqUpdateSchema (SC1, SC3)', () => {
  it('rejects an empty object with «Укажите хотя бы одно поле»', () => {
    const r = faqUpdateSchema.safeParse({})
    expect(r.success).toBe(false)
    expect(firstMessage(r)).toBe('Укажите хотя бы одно поле')
  })

  it('accepts { published: false } alone', () => {
    expect(faqUpdateSchema.parse({ published: false })).toEqual({ published: false })
  })

  it('rejects a whitespace-only question or answer', () => {
    expect(firstMessage(faqUpdateSchema.safeParse({ question: '  ' }))).toBe('Введите вопрос')
    expect(firstMessage(faqUpdateSchema.safeParse({ answer: '' }))).toBe('Введите ответ')
  })

  it('trims provided text fields', () => {
    expect(faqUpdateSchema.parse({ question: ' В? ', answer: ' О ' })).toEqual({ question: 'В?', answer: 'О' })
  })

  it('applies the length limits', () => {
    expect(faqUpdateSchema.safeParse({ question: 'в'.repeat(201) }).success).toBe(false)
    expect(faqUpdateSchema.safeParse({ answer: 'о'.repeat(2001) }).success).toBe(false)
  })
})

describe('faqReorderSchema (SC4)', () => {
  it('accepts a list of unique ids with unique positive orders', () => {
    const items = [{ id: 3, order: 1 }, { id: 1, order: 2 }]
    expect(faqReorderSchema.parse({ items })).toEqual({ items })
  })

  it.each([
    ['empty items', { items: [] }],
    ['duplicate id', { items: [{ id: 1, order: 1 }, { id: 1, order: 2 }] }],
    ['duplicate order', { items: [{ id: 1, order: 1 }, { id: 2, order: 1 }] }],
    ['non-integer id', { items: [{ id: 1.5, order: 1 }] }],
    ['non-integer order', { items: [{ id: 1, order: 1.5 }] }],
    ['order below 1', { items: [{ id: 1, order: 0 }] }],
    ['missing items', {}],
  ])('rejects %s', (_label, body) => {
    expect(faqReorderSchema.safeParse(body).success).toBe(false)
  })
})
