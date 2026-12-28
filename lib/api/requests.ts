import axios from 'axios'
import { API_ROUTES } from '@/utils/routes'
import type { RequestType } from '@/lib/enums'
import type { BirdIdAccommodation, BirdIdApplication } from '@/lib/birdid-application'

const client = axios.create()

type ContactRequestPayload = {
  type: Exclude<RequestType, 'BIRDID'>
  expeditionId?: string
  name: string
  email: string
  message: string
  isWaitlist?: boolean
  _hp?: string
}

/** BirdID application: the answers only; the server writes the message and decides the status. */
type BirdIdRequestPayload = Omit<BirdIdApplication, 'accommodation'> & {
  type: 'BIRDID'
  accommodation: BirdIdAccommodation[]
  _hp?: string
}

export const submitContactRequest = (data: ContactRequestPayload | BirdIdRequestPayload): Promise<{ id: string }> =>
  client.post<{ id: string }>(API_ROUTES.requests, data).then(r => r.data)
