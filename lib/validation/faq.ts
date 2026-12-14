import { z } from 'zod'
import { FAQ_QUESTION_MAX, FAQ_ANSWER_MAX } from '@/lib/constants'

/** Shared by the API (400 body) and the admin form, so both say the same thing. */
export const FAQ_MESSAGES = {
  questionRequired: 'Введите вопрос',
  answerRequired: 'Введите ответ',
  questionTooLong: `Вопрос не длиннее ${FAQ_QUESTION_MAX} символов`,
  answerTooLong: `Ответ не длиннее ${FAQ_ANSWER_MAX} символов`,
  nothingToUpdate: 'Укажите хотя бы одно поле',
  badOrder: 'Некорректный порядок',
} as const

// Trim first, so whitespace-only text counts as empty and limits apply to what is stored.
const questionField = z
  .string({ error: FAQ_MESSAGES.questionRequired })
  .trim()
  .min(1, FAQ_MESSAGES.questionRequired)
  .max(FAQ_QUESTION_MAX, FAQ_MESSAGES.questionTooLong)

const answerField = z
  .string({ error: FAQ_MESSAGES.answerRequired })
  .trim()
  .min(1, FAQ_MESSAGES.answerRequired)
  .max(FAQ_ANSWER_MAX, FAQ_MESSAGES.answerTooLong)

export const faqCreateSchema = z.object({
  question: questionField,
  answer: answerField,
  published: z.boolean().default(true),
})

export const faqUpdateSchema = z
  .object({
    question: questionField.optional(),
    answer: answerField.optional(),
    published: z.boolean().optional(),
  })
  .refine(data => Object.values(data).some(v => v !== undefined), FAQ_MESSAGES.nothingToUpdate)

const hasNoDuplicates = (values: number[]) => new Set(values).size === values.length

export const faqReorderSchema = z
  .object({
    items: z
      .array(z.object({ id: z.number().int().min(1), order: z.number().int().min(1) }), {
        error: FAQ_MESSAGES.badOrder,
      })
      .min(1, FAQ_MESSAGES.badOrder),
  })
  .refine(
    ({ items }) => hasNoDuplicates(items.map(i => i.id)) && hasNoDuplicates(items.map(i => i.order)),
    FAQ_MESSAGES.badOrder,
  )

export type FaqCreateInput = z.infer<typeof faqCreateSchema>
export type FaqUpdateInput = z.infer<typeof faqUpdateSchema>
export type FaqReorderInput = z.infer<typeof faqReorderSchema>
