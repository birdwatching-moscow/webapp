import axios from 'axios'
import { API_ROUTES } from '@/utils/routes'
import type { FaqEntry } from '@/types/faq'
import type { RowOrder } from '@/utils/rowOrder'

const client = axios.create()

export type FaqPayload = { question: string; answer: string; published: boolean }

export const listFaq = (): Promise<FaqEntry[]> =>
  client.get<FaqEntry[]>(API_ROUTES.admin.faq).then(r => r.data)

export const createFaq = (data: FaqPayload): Promise<FaqEntry> =>
  client.post<FaqEntry>(API_ROUTES.admin.faq, data).then(r => r.data)

export const updateFaq = (id: number, data: Partial<FaqPayload>): Promise<FaqEntry> =>
  client.patch<FaqEntry>(API_ROUTES.admin.faqItem(id), data).then(r => r.data)

export const deleteFaq = (id: number): Promise<void> =>
  client.delete(API_ROUTES.admin.faqItem(id)).then(() => undefined)

export const reorderFaq = (items: RowOrder[]): Promise<void> =>
  client.patch(API_ROUTES.admin.faqReorder, { items }).then(() => undefined)
