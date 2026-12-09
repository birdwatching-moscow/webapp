import axios from 'axios'
import { API_ROUTES } from '@/utils/routes'

const client = axios.create()

export const requestLoginCode = (data: { email: string }): Promise<{ csrfToken?: string; registered?: boolean }> =>
  client.post<{ csrfToken?: string; registered?: boolean }>(API_ROUTES.auth.requestLoginCode, data).then(res => res.data)

export const register = (data: { name: string; email: string }): Promise<{ csrfToken?: string }> =>
  client.post<{ csrfToken?: string }>(API_ROUTES.auth.register, data).then(res => res.data)

export const verifyLoginCode = (
  data: { email: string; code: string },
  csrfToken: string,
): Promise<{ next: string; challengeToken?: string }> =>
  client
    .post<{ next: string; challengeToken?: string }>(API_ROUTES.auth.verifyLoginCode, data, {
      headers: { 'x-csrf-token': csrfToken },
    })
    .then(res => res.data)

export const verifyRegistrationCode = (
  data: { email: string; code: string; name: string },
  csrfToken: string,
): Promise<{ next: string; challengeToken?: string }> =>
  client
    .post<{ next: string }>(API_ROUTES.auth.verifyRegistrationCode, data, {
      headers: { 'x-csrf-token': csrfToken },
    })
    .then(res => res.data)
