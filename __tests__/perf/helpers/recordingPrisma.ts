import { vi } from 'vitest'

export type RecordedCall = { model: string; method: string; args: Record<string, unknown> }

/**
 * A Prisma stand-in that records every model call in order.
 * `create` returns `{ id }` (+ the email for users); every other method returns `{ count: 0 }`.
 */
export const recordingPrisma = () => {
  const calls: RecordedCall[] = []
  let nextId = 0

  const model = (name: string) =>
    new Proxy({}, {
      get: (_target, method: string) =>
        vi.fn(async (args: Record<string, unknown> = {}) => {
          calls.push({ model: name, method, args })
          if (method !== 'create') return { count: 0 }
          nextId += 1
          const data = (args.data ?? {}) as Record<string, unknown>
          const id = name === 'teamMember' ? nextId : `${name}-${nextId}`
          return { id, ...(name === 'user' ? { email: data.email } : {}) }
        }),
    })

  const prisma = new Proxy({}, { get: (_target, name: string) => model(name) })
  return { prisma, calls }
}
