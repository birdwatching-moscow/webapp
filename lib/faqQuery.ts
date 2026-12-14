// Prisma query pieces for the Faq model, shared by the API, the admin pages and /faq.

/** Fields an admin sees (`FaqEntry`). */
export const FAQ_ADMIN_SELECT = {
  id: true, question: true, answer: true, order: true, published: true,
} as const

/** Display order; `id` breaks ties left by concurrent creates. */
export const FAQ_ORDER_BY = [{ order: 'asc' as const }, { id: 'asc' as const }]
