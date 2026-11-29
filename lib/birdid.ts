import { prisma } from '@/lib/prisma'

const SINGLETON_ID = 'singleton'

export type BirdIdTeamMember = {
  id: number
  name: string
  photoUrl: string
  education: string | null
  achievements: string | null
  profileLinks: string[]
}

export type BirdIdPublicData = {
  title: string
  formUrl: string | null
  startsAt: Date | null
  endsAt: Date | null
  durationDays: number | null
  durationHours: number | null
  difficulty: number | null
  registrationOpen: boolean
  schedule: string | null
  seminars: string | null
  team: BirdIdTeamMember[]
}

export async function getBirdIdPublic(): Promise<BirdIdPublicData | null> {
  return prisma.birdId.findFirst({
    where: { id: SINGLETON_ID },
    select: {
      title: true,
      formUrl: true,
      startsAt: true,
      endsAt: true,
      durationDays: true,
      durationHours: true,
      difficulty: true,
      registrationOpen: true,
      schedule: true,
      seminars: true,
      team: {
        select: {
          id: true,
          name: true,
          photoUrl: true,
          education: true,
          achievements: true,
          profileLinks: true,
        },
        orderBy: { sortOrder: 'asc' },
      },
    },
  })
}
