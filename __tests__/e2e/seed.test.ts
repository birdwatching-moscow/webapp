// @vitest-environment node
// bcryptjs hashes with Node's crypto here, as in the seed script.
import { describe, it, expect } from 'vitest'
import bcrypt from 'bcryptjs'
import { seed } from '@/e2e/seed'
import {
  BUY_WALK,
  BUYER_ORDER,
  E2E_ADMIN,
  E2E_BIRDID,
  E2E_ADMIN_RESET,
  E2E_EXPEDITION,
  E2E_LOGIN_USER,
  E2E_TEST_EMAIL_DOMAIN,
  E2E_USER,
  E2E_USER2,
  E2E_USERS,
  P3_BUYER,
  E2E_SUPERADMIN,
  P3_ISSUE_ORDER,
  P3_STALE_SUPERADMIN,
  P3_USER_BLOCK,
  P3_USER_ROLE,
  P3_USER_REFUSAL,
  P3_GUIDE,
  P3_MARKER,
  P3_SOLD_ORDER,
  P3_SOLD_WALK,
  FOREIGN_ORDER,
  HOLD_WALK,
  SOLD_OUT_WALK,
  P4_BLOCK_ADMIN_CODE,
  P4_BLOCK_ADMIN_PW,
  P4_BLOCK_USER,
  P4_FIRST_ADMIN,
  P4_RESET_ADMIN,
  P4_RESET_ADMIN_LOGIN,
} from '@/e2e/fixtures/seedData'
import { recordingPrisma, type RecordedCall } from '../perf/helpers/recordingPrisma'

// e2e-coverage SC19: the E2E seed writes only to a local DB, resets its own data and creates the fixed world.

const LOCAL_ENV = { databaseUrl: 'postgresql://postgres:postgres@localhost:5432/e2e' }

const run = async (env = LOCAL_ENV) => {
  const { prisma, calls } = recordingPrisma()
  await seed({ prisma: prisma as never, env })
  return calls
}

const creates = (calls: RecordedCall[], model: string) =>
  calls.filter(c => c.model === model && c.method === 'create').map(c => c.args.data as Record<string, unknown>)

describe('E2E seed: guard', () => {
  it.each([
    ['a remote DB', 'postgresql://u:p@db.example.com:5432/app'],
    ['a private-network DB', 'postgresql://u:p@10.0.0.5:5432/app'],
    ['no DATABASE_URL', undefined],
    ['a DATABASE_URL that is not a URL', 'not a url'],
  ])('refuses %s before any DB call', async (_name, databaseUrl) => {
    const { prisma, calls } = recordingPrisma()

    await expect(seed({ prisma: prisma as never, env: { databaseUrl } })).rejects.toThrow()
    expect(calls).toEqual([])
  })

  it('runs against 127.0.0.1', async () => {
    const calls = await run({ databaseUrl: 'postgresql://u:p@127.0.0.1:5432/e2e' })
    expect(creates(calls, 'user')).toHaveLength(E2E_USERS.length)
  })
})

describe('E2E seed: reset', () => {
  it('deletes before it creates anything', async () => {
    const calls = await run()
    const firstCreate = calls.findIndex(c => c.method === 'create')
    const lastDelete = calls.map(c => c.method).lastIndexOf('deleteMany')

    expect(lastDelete).toBeGreaterThan(-1)
    expect(lastDelete).toBeLessThan(firstCreate)
  })

  it('deletes tickets, order items and orders before the walks and users they point to', async () => {
    const calls = await run()
    const deleted = calls.filter(c => c.method === 'deleteMany').map(c => c.model)
    const at = (model: string) => deleted.indexOf(model)

    for (const model of ['ticket', 'orderItem', 'order', 'ticketType', 'walk', 'user']) {
      expect(deleted, model).toContain(model)
    }
    expect(at('ticket')).toBeLessThan(at('order'))
    expect(at('orderItem')).toBeLessThan(at('order'))
    expect(at('orderItem')).toBeLessThan(at('walk'))
    expect(at('ticketType')).toBeLessThan(at('walk'))
    expect(at('order')).toBeLessThan(at('user'))
  })

  it('removes the E2E users also by email (an earlier run may have left them under another id)', async () => {
    const calls = await run()
    const userDelete = calls.find(c => c.model === 'user' && c.method === 'deleteMany')

    for (const user of E2E_USERS) expect(JSON.stringify(userDelete?.args)).toContain(user.email)
  })

  // e2e-p1 SC25: login tests leave codes, admin challenges and requests for @example.test emails behind
  it.each(['loginCode', 'adminLoginChallenge', 'request'])(
    'deletes %s rows of test emails before creating anything',
    async (model) => {
      const calls = await run()
      const at = calls.findIndex(c => c.model === model && c.method === 'deleteMany')
      const firstCreate = calls.findIndex(c => c.method === 'create')

      expect(at, model).toBeGreaterThan(-1)
      expect(at).toBeLessThan(firstCreate)
      expect(JSON.stringify(calls[at].args)).toContain(E2E_TEST_EMAIL_DOMAIN)
    },
  )

  it('deletes the BirdID singleton before creating anything', async () => {
    const calls = await run()
    const at = calls.findIndex(c => c.model === 'birdId' && c.method === 'deleteMany')

    expect(at).toBeGreaterThan(-1)
    expect(at).toBeLessThan(calls.findIndex(c => c.method === 'create'))
  })

  // e2e-p3c SC11: expeditions made by admin-edit tests, children first, before the team members
  it.each(['request', 'expeditionDay', 'expeditionTicketType', 'expedition'])(
    'deletes %s rows of P3-marked expeditions before the team members',
    async (model) => {
      const calls = await run()
      const at = calls.findIndex(c => c.model === model && c.method === 'deleteMany' && JSON.stringify(c.args).includes(P3_MARKER))
      const teamMembers = calls.findIndex(c => c.model === 'teamMember' && c.method === 'deleteMany')

      expect(at, model).toBeGreaterThan(-1)
      expect(at).toBeLessThan(teamMembers)
    },
  )

  it.each(['walk', 'faq', 'teamMember'])('deletes every %s carrying the P3 marker before creating anything', async (model) => {
    const calls = await run()
    const deletes = calls.filter(c => c.model === model && c.method === 'deleteMany')
    const firstCreate = calls.findIndex(c => c.method === 'create')

    const marked = deletes.find(c => JSON.stringify(c.args).includes(P3_MARKER))
    expect(marked, `${model} deleteMany by marker`).toBeDefined()
    expect(calls.indexOf(marked!)).toBeLessThan(firstCreate)
  })

  it('deletes role-change log rows of the seeded users before the users', async () => {
    const calls = await run()
    const logs = calls.findIndex(c => c.model === 'roleChangeLog' && c.method === 'deleteMany')
    const users = calls.findIndex(c => c.model === 'user' && c.method === 'deleteMany')

    expect(logs).toBeGreaterThan(-1)
    expect(logs).toBeLessThan(users)
  })

  it("deletes the seeded users' password reset tokens before the users", async () => {
    const calls = await run()
    const tokens = calls.findIndex(c => c.model === 'passwordResetToken' && c.method === 'deleteMany')
    const users = calls.findIndex(c => c.model === 'user' && c.method === 'deleteMany')

    expect(tokens).toBeGreaterThan(-1)
    expect(tokens).toBeLessThan(users)
  })

  // e2e-p4-login SC11: a user a registration test created (any id) is gone after the next seed
  const byDomain = JSON.stringify({ endsWith: E2E_TEST_EMAIL_DOMAIN })
  it('deletes every user under the test domain, after orders and role logs, before creating anything', async () => {
    const calls = await run()
    const sweep = calls.findIndex(c => c.model === 'user' && c.method === 'deleteMany'
      && JSON.stringify(c.args).includes(byDomain))
    const at = (model: string) => calls.findIndex(c => c.model === model && c.method === 'deleteMany')

    expect(sweep).toBeGreaterThan(-1)
    expect(sweep).toBeGreaterThan(at('order'))
    expect(sweep).toBeGreaterThan(at('roleChangeLog'))
    expect(sweep).toBeLessThan(calls.findIndex(c => c.method === 'create'))
  })

  it('deletes the password reset tokens of every test-domain user before the users', async () => {
    const calls = await run()
    const tokens = calls.findIndex(c => c.model === 'passwordResetToken' && c.method === 'deleteMany'
      && JSON.stringify(c.args).includes(byDomain))
    const users = calls.findIndex(c => c.model === 'user' && c.method === 'deleteMany')

    expect(tokens).toBeGreaterThan(-1)
    expect(tokens).toBeLessThan(users)
  })

  it('gives the same calls on a second run', async () => {
    expect(await run()).toEqual(await run())
  })
})

describe('E2E seed: data', () => {
  it('creates the USERs (one of them P3-only) and two ADMINs with sessionVersion 0', async () => {
    const users = creates(await run(), 'user')

    expect(users).toEqual([
      expect.objectContaining({ id: E2E_USER.id, email: E2E_USER.email, role: 'USER', sessionVersion: 0 }),
      expect.objectContaining({ id: E2E_USER2.id, email: E2E_USER2.email, role: 'USER', sessionVersion: 0 }),
      expect.objectContaining({ id: E2E_LOGIN_USER.id, email: E2E_LOGIN_USER.email, role: 'USER', sessionVersion: 0 }),
      expect.objectContaining({ id: E2E_ADMIN.id, email: E2E_ADMIN.email, role: 'ADMIN', sessionVersion: 0 }),
      expect.objectContaining({ id: E2E_ADMIN_RESET.id, email: E2E_ADMIN_RESET.email, role: 'ADMIN', sessionVersion: 0 }),
      expect.objectContaining({ id: P3_BUYER.id, email: P3_BUYER.email, role: 'USER', sessionVersion: 0 }),
      expect.objectContaining({ id: E2E_SUPERADMIN.id, email: E2E_SUPERADMIN.email, role: 'SUPERADMIN', sessionVersion: 0 }),
      expect.objectContaining({ id: P3_STALE_SUPERADMIN.id, role: 'SUPERADMIN', sessionVersion: 0 }),
      expect.objectContaining({ id: P3_USER_BLOCK.id, role: 'USER', sessionVersion: 0, blockedAt: null }),
      expect.objectContaining({ id: P3_USER_ROLE.id, role: 'USER', sessionVersion: 0 }),
      expect.objectContaining({ id: P3_USER_REFUSAL.id, role: 'USER', sessionVersion: 0 }),
      expect.objectContaining({ id: P4_BLOCK_USER.id, email: P4_BLOCK_USER.email, role: 'USER', blockedAt: null }),
      expect.objectContaining({ id: P4_BLOCK_ADMIN_CODE.id, role: 'ADMIN', sessionVersion: 0 }),
      expect.objectContaining({ id: P4_BLOCK_ADMIN_PW.id, role: 'ADMIN', sessionVersion: 0 }),
      expect.objectContaining({ id: P4_RESET_ADMIN.id, role: 'ADMIN', sessionVersion: 0 }),
      expect.objectContaining({ id: P4_RESET_ADMIN_LOGIN.id, role: 'ADMIN', sessionVersion: 0 }),
      expect.objectContaining({ id: P4_FIRST_ADMIN.id, role: 'ADMIN', sessionVersion: 0 }),
    ])
  })

  // e2e-p4-login SC11: the login edge-case admins
  it('gives the P4 admins a bcrypt hash of their password, and the first-login admin none', async () => {
    const users = creates(await run(), 'user')

    for (const admin of [P4_BLOCK_ADMIN_CODE, P4_BLOCK_ADMIN_PW, P4_RESET_ADMIN, P4_RESET_ADMIN_LOGIN]) {
      const created = users.find(u => u.id === admin.id)!
      expect(bcrypt.compareSync(admin.password, created.passwordHash as string), admin.email).toBe(true)
      expect(created.passwordResetRequired, admin.email).toBe(false)
    }
    const first = users.find(u => u.id === P4_FIRST_ADMIN.id)!
    expect(first.passwordHash).toBeNull()
    expect(first.passwordResetRequired).toBe(false)
  })

  it('gives the admins a bcrypt hash of the test password, and only the reset admin passwordResetRequired', async () => {
    const users = creates(await run(), 'user')

    for (const admin of [E2E_ADMIN, E2E_ADMIN_RESET, E2E_SUPERADMIN]) {
      const created = users.find(u => u.id === admin.id)!
      expect(bcrypt.compareSync(admin.password, created.passwordHash as string), admin.email).toBe(true)
      expect(created.passwordResetRequired, admin.email).toBe(admin.passwordResetRequired)
    }
    for (const user of [E2E_USER, E2E_USER2, E2E_LOGIN_USER]) {
      expect(users.find(u => u.id === user.id)?.passwordHash ?? null, user.email).toBeNull()
    }
  })

  it('creates the three ACTIVE walks with their fixed ids, slugs, capacities and ticket types', async () => {
    const walks = creates(await run(), 'walk')

    for (const walk of [BUY_WALK, SOLD_OUT_WALK, HOLD_WALK]) {
      const created = walks.find(w => w.id === walk.id)
      expect(created, walk.slug).toMatchObject({
        slug: walk.slug,
        title: walk.title,
        capacity: walk.capacity,
        priceKopecks: walk.priceKopecks,
        status: 'ACTIVE',
      })
      expect(JSON.stringify(created?.ticketTypes)).toContain(String(walk.ticketTypes[0].id))
    }
    expect(walks).toHaveLength(4) // three shared walks and the P3 sold walk
  })

  it('creates the two paid orders, each with one ticket for its owner', async () => {
    const calls = await run()
    const orders = creates(calls, 'order')
    const tickets = creates(calls, 'ticket')

    for (const order of [BUYER_ORDER, FOREIGN_ORDER]) {
      expect(orders.find(o => o.id === order.id), order.id).toMatchObject({ userId: order.userId, status: 'PAID' })
      expect(tickets.find(t => t.id === order.ticketId), order.ticketId).toMatchObject({
        orderId: order.id,
        userId: order.userId,
        walkId: order.walkId,
      })
    }
    expect(tickets).toHaveLength(3) // two shared paid orders and the P3 one
  })

  it('fills the sold-out walk and leaves the hold walk empty', async () => {
    const tickets = creates(await run(), 'ticket')

    expect(tickets.filter(t => t.walkId === SOLD_OUT_WALK.id)).toHaveLength(SOLD_OUT_WALK.capacity)
    expect(tickets.filter(t => t.walkId === HOLD_WALK.id)).toHaveLength(0)
  })

  // e2e-p2 SC13: /birdid has no heading without its singleton row
  it('creates the BirdID singleton', async () => {
    const birdIds = creates(await run(), 'birdId')

    expect(birdIds).toEqual([expect.objectContaining({ id: E2E_BIRDID.id, title: E2E_BIRDID.title })])
  })

  // e2e-p3 SC13: rows only the admin-edit project uses
  it('creates the P3 guide, the sold P3 walk and its paid order with one ticket', async () => {
    const calls = await run()

    expect(creates(calls, 'teamMember')).toContainEqual(expect.objectContaining({ id: P3_GUIDE.id, name: P3_GUIDE.name }))
    expect(creates(calls, 'walk').find(w => w.id === P3_SOLD_WALK.id)).toMatchObject({
      slug: P3_SOLD_WALK.slug, title: P3_SOLD_WALK.title, capacity: P3_SOLD_WALK.capacity, status: 'ACTIVE', guideId: P3_GUIDE.id,
    })
    expect(creates(calls, 'user')).toContainEqual(expect.objectContaining({ id: P3_BUYER.id, email: P3_BUYER.email, role: 'USER' }))
    expect(creates(calls, 'order').find(o => o.id === P3_SOLD_ORDER.id)).toMatchObject({ userId: P3_BUYER.id, status: 'PAID' })
    expect(creates(calls, 'ticket').filter(t => t.walkId === P3_SOLD_WALK.id)).toHaveLength(1)
  })

  // e2e-p3b SC8: the order the resolve flow works on
  it('creates the P3 order with an open payment issue', async () => {
    const order = creates(await run(), 'order').find(o => o.id === P3_ISSUE_ORDER.id)

    expect(order).toMatchObject({ userId: P3_ISSUE_ORDER.userId, status: 'PAID', paymentIssue: P3_ISSUE_ORDER.paymentIssue })
    expect(order?.paymentIssueResolvedAt ?? null).toBeNull()
  })

  it('starts the P3 walk after every other seeded walk', async () => {
    const walks = creates(await run(), 'walk')
    const p3 = walks.find(w => w.id === P3_SOLD_WALK.id)!
    for (const walk of walks.filter(w => w.id !== P3_SOLD_WALK.id)) {
      expect((walk.startsAt as Date).getTime(), String(walk.slug)).toBeLessThan((p3.startsAt as Date).getTime())
    }
  })

  it('creates one ACTIVE expedition', async () => {
    const expeditions = creates(await run(), 'expedition')

    expect(expeditions).toEqual([
      expect.objectContaining({ id: E2E_EXPEDITION.id, slug: E2E_EXPEDITION.slug, title: E2E_EXPEDITION.title, status: 'ACTIVE' }),
    ])
  })
})
