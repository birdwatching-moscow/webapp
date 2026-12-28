'use server'
import type { ActionResult } from '@/types/actionResult'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isAdmin } from '@/lib/auth/permissions'
import { reorderRows, idsToOrder } from '@/lib/reorderRows'
import { EventStatus } from '@/generated/prisma/client'

async function requireAdmin() {
  const session = await auth()
  if (!session || !isAdmin(session.user.role)) throw new Error('Недостаточно прав')
  return session
}

type TeamMemberInput = {
  name: string
  photoUrl: string
  education?: string
  achievements?: string
  profileLinks: string[]
  sortOrder: number
}

export async function createTeamMember(input: TeamMemberInput): Promise<number> {
  const session = await requireAdmin()
  const member = await prisma.teamMember.create({ data: { ...input, createdBy: session.user.email ?? null } })
  return member.id
}

export async function updateTeamMember(id: number, input: TeamMemberInput): Promise<void> {
  await requireAdmin()
  await prisma.teamMember.update({ where: { id }, data: input })
}

export type SaveMemberState = { success: true } | { success: false; error: string } | null

export async function saveTeamMemberForm(
  _prev: SaveMemberState,
  formData: FormData,
): Promise<SaveMemberState> {
  try {
    await requireAdmin()
    const id = parseInt(formData.get('memberId') as string, 10)
    const sortOrder = parseInt(formData.get('sortOrder') as string, 10)
    const name = (formData.get('name') as string ?? '').trim()
    const photoUrl = (formData.get('photoUrl') as string ?? '').trim()
    const education = (formData.get('education') as string ?? '').trim()
    const achievements = (formData.get('achievements') as string ?? '').trim()
    const link = ((formData.get('profileLink') as string) ?? '').trim()

    if (!name)         return { success: false, error: 'Укажите имя' }
    if (!photoUrl)     return { success: false, error: 'Загрузите фото' }
    if (!education)    return { success: false, error: 'Заполните поле «Образование»' }
    if (!achievements) return { success: false, error: 'Заполните поле «Достижения»' }
    if (!link)         return { success: false, error: 'Заполните поле «Профиль»' }

    await prisma.teamMember.update({
      where: { id },
      data: { name, photoUrl, education, achievements, profileLinks: [link], sortOrder },
    })
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Ошибка при сохранении' }
  }
  redirect('/admin/team')
}

export async function reorderTeamMembers(orderedIds: number[]): Promise<void> {
  await requireAdmin()
  await reorderRows(idsToOrder(orderedIds), (id, order) =>
    prisma.teamMember.update({ where: { id }, data: { sortOrder: order } }),
  )
}

/** A refusal is returned, not thrown: production builds hide a thrown message from the admin. */
export async function deleteTeamMember(id: number): Promise<ActionResult> {
  await requireAdmin()
  const [walkCount, expeditionCount] = await Promise.all([
    prisma.walk.count({ where: { guideId: id, status: EventStatus.ACTIVE } }),
    prisma.expedition.count({ where: { guides: { some: { id } }, status: EventStatus.ACTIVE } }),
  ])
  const total = walkCount + expeditionCount
  if (total > 0) {
    return {
      ok: false,
      error: `Участник назначен гидом на ${total} активных ${total === 1 ? 'событие' : 'события'}. Сначала снимите его с событий.`,
    }
  }
  await prisma.teamMember.delete({ where: { id } })
  return { ok: true }
}
