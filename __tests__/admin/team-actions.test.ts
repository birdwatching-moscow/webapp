import { describe, it, expect, vi, beforeEach } from 'vitest'

const { authMock, teamMemberMock, walkMock, expeditionMock, transactionMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  teamMemberMock: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  walkMock: { count: vi.fn() },
  expeditionMock: { count: vi.fn() },
  transactionMock: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    teamMember: teamMemberMock,
    walk: walkMock,
    expedition: expeditionMock,
    $transaction: transactionMock,
  },
}))

import { createTeamMember, updateTeamMember, deleteTeamMember, reorderTeamMembers } from '@/app/admin/team/_actions'

const ADMIN_SESSION = { user: { id: 'u1', role: 'ADMIN' as const, name: 'Admin' } }

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(ADMIN_SESSION)
  teamMemberMock.findFirst.mockResolvedValue({ id: 1, name: 'Guide' })
})

const VALID_MEMBER_INPUT = {
  name: 'Guide Name',
  photoUrl: 'https://example.com/photo.jpg',
  profileLinks: [],
  sortOrder: 1,
}

describe('createTeamMember', () => {
  it('returns the new member id', async () => {
    teamMemberMock.create.mockResolvedValue({ id: 5 })
    const id = await createTeamMember(VALID_MEMBER_INPUT)
    expect(id).toBe(5)
  })
})

describe('updateTeamMember', () => {
  it('calls prisma.teamMember.update with the provided data', async () => {
    teamMemberMock.update.mockResolvedValue({ id: 1 })
    await updateTeamMember(1, VALID_MEMBER_INPUT)
    expect(teamMemberMock.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 1 } })
    )
  })
})

describe('deleteTeamMember', () => {
  // Refusals are returned, not thrown: a production build hides a thrown message from the admin
  // (e2e-p3: «Minified React error #441» instead of the reason).
  it('refuses with "гидом на" when member is assigned as guide on walks or expeditions', async () => {
    walkMock.count.mockResolvedValue(2)
    expeditionMock.count.mockResolvedValue(1)
    await expect(deleteTeamMember(1)).resolves.toEqual({ ok: false, error: expect.stringMatching(/гидом на 3/) })
    expect(teamMemberMock.delete).not.toHaveBeenCalled()
  })

  it('refuses even when assigned only to walks (count > 0)', async () => {
    walkMock.count.mockResolvedValue(1)
    expeditionMock.count.mockResolvedValue(0)
    await expect(deleteTeamMember(1)).resolves.toEqual({ ok: false, error: expect.stringMatching(/гидом на 1/) })
  })

  it('refuses even when assigned only to expeditions (count > 0)', async () => {
    walkMock.count.mockResolvedValue(0)
    expeditionMock.count.mockResolvedValue(1)
    await expect(deleteTeamMember(1)).resolves.toEqual({ ok: false, error: expect.stringMatching(/гидом на/) })
  })

  it('deletes when member is not assigned to any events', async () => {
    walkMock.count.mockResolvedValue(0)
    expeditionMock.count.mockResolvedValue(0)
    teamMemberMock.delete.mockResolvedValue({ id: 1 })
    await expect(deleteTeamMember(1)).resolves.toEqual({ ok: true })
    expect(teamMemberMock.delete).toHaveBeenCalled()
  })
})

describe('reorderTeamMembers', () => {
  it('calls $transaction once', async () => {
    transactionMock.mockResolvedValue([])
    teamMemberMock.update.mockResolvedValue({})
    await reorderTeamMembers([3, 1, 2])
    expect(transactionMock).toHaveBeenCalledOnce()
  })

  it('assigns sortOrder 1-indexed by array position', async () => {
    transactionMock.mockImplementation((ops: Promise<unknown>[]) => Promise.all(ops))
    teamMemberMock.update.mockResolvedValue({})
    await reorderTeamMembers([3, 1, 2])
    expect(teamMemberMock.update).toHaveBeenNthCalledWith(1, { where: { id: 3 }, data: { sortOrder: 1 } })
    expect(teamMemberMock.update).toHaveBeenNthCalledWith(2, { where: { id: 1 }, data: { sortOrder: 2 } })
    expect(teamMemberMock.update).toHaveBeenNthCalledWith(3, { where: { id: 2 }, data: { sortOrder: 3 } })
  })
})
