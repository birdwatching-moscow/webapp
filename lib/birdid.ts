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

export type BirdIdTicketType = {
  name: string
  priceKopecks: number | null
  capacity: number
  description: string | null
  sortOrder: number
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
  registrationDeadline: Date | null
  schedule: string | null
  seminars: string | null
  includedInPrice: string[]
  notIncluded: string[]
  ticketTypes: BirdIdTicketType[]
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
      registrationDeadline: true,
      schedule: true,
      seminars: true,
      includedInPrice: true,
      notIncluded: true,
      ticketTypes: {
        select: {
          name: true,
          priceKopecks: true,
          capacity: true,
          description: true,
          sortOrder: true,
        },
        orderBy: { sortOrder: 'asc' },
      },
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
