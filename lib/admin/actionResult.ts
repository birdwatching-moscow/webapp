import type { ActionResult } from '@/types/actionResult'

/** An expected failure whose message the admin should see, e.g. «Прогулка не найдена». */
export class ActionError extends Error {}

/**
 * Runs a server action body: an ActionError becomes `{ ok: false, error }`; anything else
 * (a database failure, a bug) still throws, so Next.js logs it.
 */
export const runAction = async <T extends object = object>(body: () => Promise<T | void>): Promise<ActionResult<T>> => {
  try {
    const value = await body()
    return { ok: true, ...(value ?? {}) } as ActionResult<T>
  } catch (e) {
    if (e instanceof ActionError) return { ok: false, error: e.message }
    throw e
  }
}
