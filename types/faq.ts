/** One FAQ item as the admin sees it. (`FaqItem` is taken by the admin manual's own FAQ.) */
export type FaqEntry = {
  id: number
  question: string
  answer: string
  order: number
  published: boolean
}

/** What the public /faq page needs. */
export type PublicFaqEntry = Pick<FaqEntry, 'id' | 'question' | 'answer'>
