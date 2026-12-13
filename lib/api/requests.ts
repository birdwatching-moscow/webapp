import axios from 'axios'
import { API_ROUTES } from '@/utils/routes'
import type { RequestType } from '@/lib/enums'

const client = axios.create()

type ContactRequestPayload = {
  type: RequestType
  expeditionId?: string
  name: string
  email: string
  message: string
  isWaitlist?: boolean
  _hp?: string
}

export const submitContactRequest = (data: ContactRequestPayload): Promise<{ id: string }> =>
  client.post<{ id: string }>(API_ROUTES.requests, data).then(r => r.data)
