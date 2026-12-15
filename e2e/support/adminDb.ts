import { randomUUID } from 'node:crypto'
import { P3_GUIDE, P3_MARKER } from '../fixtures/seedData'
import type { TestDb } from './db'

// e2e-p3: arrange and read admin-edit data through `pg` (local database only, see db.ts). Server
// actions have no API, so "an existing walk" is inserted here and the change is made in the UI.
// Everything created carries P3_MARKER and the attempt's tag; cleanupTag deletes one attempt's rows.

const NAME_MAX = 50 // TeamMember.name, the shortest name column P3 writes
/** After every other seeded walk, so the shared walks keep their places on /walks. */
const DEFAULT_START = '2099-12-31T20:00:00.000Z'
const WALK_HOURS = 3
const MS_PER_HOUR = 3_600_000
const COVER = '/images/parks/gbs.jpg'
const PRICE_KOPECKS = 150_000
const CAPACITY = 10

type Queryable = Pick<TestDb, 'query'>

export type WalkStatus = 'DRAFT' | 'ACTIVE' | 'PAST' | 'CANCELLED' | 'DELETED'

export type WalkRow = {
  id: string
  slug: string
  title: string
  subtitle: string | null
  status: WalkStatus
  capacity: number
  priceKopecks: number
  createdBy: string | null
  publishedAt: Date | null
  publishedBy: string | null
}

/** One per test attempt: a retry gets a new tag, so it never meets what a failed attempt left. */
export function p3Tag({ workerIndex, retry }: { workerIndex: number; retry: number }, n: number): string {
  return `w${workerIndex}r${retry}n${n}`
}

/** `[E2E-P3] <label> <tag>`, cut to fit the shortest name column. */
export function p3Name(tag: string, label: string): string {
  const room = NAME_MAX - P3_MARKER.length - tag.length - 2
  return `${P3_MARKER} ${label.slice(0, room)} ${tag}`
}

/** Deletes the rows one attempt created, children first. Runs in teardown, also after a failure. */
export async function cleanupTag(db: Queryable, tag: string): Promise<void> {
  if (!tag) throw new Error('cleanupTag needs a tag: an empty one would match every marked row')
  const like = [`%${tag}%`]
  await db.query('DELETE FROM "TicketType" WHERE "walkId" IN (SELECT id FROM "Walk" WHERE title LIKE $1)', like)
  await db.query('DELETE FROM "Walk" WHERE title LIKE $1', like)
  await db.query('DELETE FROM "Faq" WHERE question LIKE $1', like)
  await db.query('DELETE FROM "TeamMember" WHERE name LIKE $1', like)
}

type InsertWalk = {
  title: string
  status: WalkStatus
  /** true: every field publishing needs is filled; false: only what «Создать черновик» needs. */
  complete: boolean
  startsAt?: string
}

/** Inserts a walk with one ticket type; its guide is P3_GUIDE. */
export async function insertWalk(db: Queryable, { title, status, complete, startsAt = DEFAULT_START }: InsertWalk) {
  const id = randomUUID()
  const slug = `e2e-p3-${id.slice(0, 8)}`
  const start = new Date(startsAt)
  const text = (value: string) => (complete ? value : null)
  await db.query(
    `INSERT INTO "Walk" (id, slug, title, subtitle, description, "startsAt", "endsAt", location, "priceKopecks",
       capacity, "guideId", status, "coverPhotoUrl", "coverPhotoCredit", "ticketDateTime", "meetingPoint",
       directions, accompaniment, "importantInfo", "publishedAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::"EventStatus", $13, $14, $15, $16, $17, $18, $19, $20, now())`,
    [
      id, slug, title,
      text('Подзаголовок E2E'),
      complete ? 'Описание E2E-прогулки.' : '',
      start,
      complete ? new Date(start.getTime() + WALK_HOURS * MS_PER_HOUR) : null,
      complete ? 'Главный ботанический сад' : '',
      complete ? PRICE_KOPECKS : 0,
      complete ? CAPACITY : 0,
      P3_GUIDE.id,
      status,
      complete ? COVER : '',
      text('Фото: E2E'),
      text('31 декабря · 23:00'),
      text('У входа'),
      text('Метро'),
      text('Гид E2E'),
      text('Возьмите бинокль'),
      status === 'DRAFT' ? null : new Date(),
    ],
  )
  await db.query(
    'INSERT INTO "TicketType" ("walkId", name, "priceKopecks", capacity, "sortOrder") VALUES ($1, $2, $3, $4, 0)',
    complete ? [id, 'Взрослый', PRICE_KOPECKS, CAPACITY] : [id, 'Стандартный', null, 0],
  )
  return { id, slug }
}

const WALK_COLUMNS = `id, slug, title, subtitle, status, capacity, "priceKopecks", "createdBy", "publishedAt", "publishedBy"`

export async function walkById(db: Queryable, id: string): Promise<WalkRow | null> {
  const { rows } = await db.query<WalkRow>(`SELECT ${WALK_COLUMNS} FROM "Walk" WHERE id = $1`, [id])
  return rows[0] ?? null
}

export async function walkByTitle(db: Queryable, title: string): Promise<WalkRow | null> {
  const { rows } = await db.query<WalkRow>(`SELECT ${WALK_COLUMNS} FROM "Walk" WHERE title = $1`, [title])
  return rows[0] ?? null
}

export async function ticketTypeCount(db: Queryable, walkId: string): Promise<number> {
  const { rows } = await db.query<{ n: string }>('SELECT count(*) AS n FROM "TicketType" WHERE "walkId" = $1', [walkId])
  return Number(rows[0].n)
}

/** This attempt's FAQ rows in display order. */
export async function faqRows(db: Queryable, tag: string): Promise<{ question: string; order: number; published: boolean }[]> {
  const { rows } = await db.query<{ question: string; order: number; published: boolean }>(
    'SELECT question, "order", published FROM "Faq" WHERE question LIKE $1 ORDER BY "order"',
    [`%${tag}%`],
  )
  return rows
}

export async function teamMemberByName(db: Queryable, name: string): Promise<{ id: number } | null> {
  const { rows } = await db.query<{ id: number }>('SELECT id FROM "TeamMember" WHERE name = $1', [name])
  return rows[0] ?? null
}

/** Puts the P3 sold walk back as seeded, in case a test changed it. */
export async function restoreP3SoldWalk(db: Queryable, walk: { id: string; capacity: number }): Promise<void> {
  await db.query('UPDATE "Walk" SET capacity = $2, status = \'ACTIVE\'::"EventStatus" WHERE id = $1', [walk.id, walk.capacity])
}
