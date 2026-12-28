import { randomUUID } from 'node:crypto'
import { E2E_GUIDE_NAME, P3_ISSUE_ORDER, P3_MARKER } from '../fixtures/seedData'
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
  // e2e-p3c: expeditions and their children first
  const tagged = 'SELECT id FROM "Expedition" WHERE title LIKE $1'
  await db.query(`DELETE FROM "Request" WHERE "expeditionId" IN (${tagged})`, like)
  await db.query(`DELETE FROM "ExpeditionDay" WHERE "expeditionId" IN (${tagged})`, like)
  await db.query(`DELETE FROM "ExpeditionTicketType" WHERE "expeditionId" IN (${tagged})`, like)
  await db.query('DELETE FROM "Expedition" WHERE title LIKE $1', like)
  await db.query('DELETE FROM "TicketType" WHERE "walkId" IN (SELECT id FROM "Walk" WHERE title LIKE $1)', like)
  await db.query('DELETE FROM "Walk" WHERE title LIKE $1', like)
  await db.query('DELETE FROM "Faq" WHERE question LIKE $1', like)
  await db.query('DELETE FROM "TeamMember" WHERE name LIKE $1', like)
  await db.query('DELETE FROM "Request" WHERE name LIKE $1', like)
}

type InsertWalk = {
  title: string
  status: WalkStatus
  /** true: every field publishing needs is filled; false: only what «Создать черновик» needs. */
  complete: boolean
  startsAt?: string
}

/**
 * Inserts a walk with one ticket type. Its guide is the seeded «E2E Guide», never P3_GUIDE: the team
 * spec counts P3_GUIDE's active walks, and walks inserted by other files must not change that count.
 */
export async function insertWalk(db: Queryable, { title, status, complete, startsAt = DEFAULT_START }: InsertWalk) {
  const id = randomUUID()
  const slug = `e2e-p3-${id.slice(0, 8)}`
  const start = new Date(startsAt)
  const text = (value: string) => (complete ? value : null)
  await db.query(
    `INSERT INTO "Walk" (id, slug, title, subtitle, description, "startsAt", "endsAt", location, "priceKopecks",
       capacity, "guideId", status, "coverPhotoUrl", "coverPhotoCredit", "ticketDateTime", "meetingPoint",
       directions, accompaniment, "importantInfo", "publishedAt", "coverPhotoAlt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, (SELECT id FROM "TeamMember" WHERE name = $11 LIMIT 1), $12::"EventStatus", $13, $14, $15, $16, $17, $18, $19, $20, $21, now())`,
    [
      id, slug, title,
      text('Подзаголовок E2E'),
      complete ? 'Описание E2E-прогулки.' : '',
      start,
      complete ? new Date(start.getTime() + WALK_HOURS * MS_PER_HOUR) : null,
      complete ? 'Главный ботанический сад' : '',
      complete ? PRICE_KOPECKS : 0,
      complete ? CAPACITY : 0,
      E2E_GUIDE_NAME,
      status,
      complete ? COVER : '',
      text('Фото: E2E'),
      text('31 декабря · 23:00'),
      text('У входа'),
      text('Метро'),
      text('Гид E2E'),
      text('Возьмите бинокль'),
      status === 'DRAFT' ? null : new Date(),
      text('Обложка E2E'),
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

// ─── e2e-p3b: orders, requests, users ────────────────────────────────────────────────────────

type Role = 'USER' | 'ADMIN' | 'SUPERADMIN'

/**
 * Puts one seeded P3 user back as seeded and forgets its role changes. Each spec file restores only the
 * rows it owns (in beforeEach): locally files run in parallel, so a shared restore would undo another
 * file's test halfway through.
 */
export async function restoreUser(db: Queryable, { id, role }: { id: string; role: Role }): Promise<void> {
  await db.query('DELETE FROM "RoleChangeLog" WHERE "targetUserId" = $1', [id])
  await db.query('UPDATE "User" SET role = $2::"Role", "blockedAt" = NULL, "sessionVersion" = 0 WHERE id = $1', [id, role])
}

/** Puts the P3 issue order back to «open». */
export async function restoreIssueOrder(db: Queryable): Promise<void> {
  await db.query(
    `UPDATE "Order" SET "paymentIssueResolvedAt" = NULL, "paymentIssueResolvedById" = NULL, "paymentIssueResolution" = NULL
     WHERE id = $1`,
    [P3_ISSUE_ORDER.id],
  )
}

export async function userState(db: Queryable, id: string): Promise<{ role: Role; blockedAt: Date | null; sessionVersion: number }> {
  const { rows } = await db.query<{ role: Role; blockedAt: Date | null; sessionVersion: number }>(
    'SELECT role, "blockedAt", "sessionVersion" FROM "User" WHERE id = $1',
    [id],
  )
  if (!rows[0]) throw new Error(`Seeded user ${id} is missing: run pnpm e2e:seed`)
  return rows[0]
}

export async function setUserRole(db: Queryable, id: string, role: Role): Promise<void> {
  await db.query('UPDATE "User" SET role = $2::"Role" WHERE id = $1', [id, role])
}

export async function roleChanges(db: Queryable, targetUserId: string): Promise<{ fromRole: Role; toRole: Role; changedByUserId: string }[]> {
  const { rows } = await db.query<{ fromRole: Role; toRole: Role; changedByUserId: string }>(
    'SELECT "fromRole", "toRole", "changedByUserId" FROM "RoleChangeLog" WHERE "targetUserId" = $1 ORDER BY "createdAt"',
    [targetUserId],
  )
  return rows
}

export async function issueState(db: Queryable, orderId: string): Promise<{
  paymentIssueResolvedAt: Date | null
  paymentIssueResolvedById: string | null
  paymentIssueResolution: string | null
}> {
  const { rows } = await db.query<{
    paymentIssueResolvedAt: Date | null
    paymentIssueResolvedById: string | null
    paymentIssueResolution: string | null
  }>('SELECT "paymentIssueResolvedAt", "paymentIssueResolvedById", "paymentIssueResolution" FROM "Order" WHERE id = $1', [orderId])
  if (!rows[0]) throw new Error(`Seeded order ${orderId} is missing: run pnpm e2e:seed`)
  return rows[0]
}

/** A contact request as the form would store it (status NEW). */
export async function insertRequest(
  db: Queryable,
  { type, name, email, expeditionId = null, status = 'NEW' }: { type: string; name: string; email: string; expeditionId?: string | null; status?: string },
): Promise<string> {
  const id = randomUUID()
  await db.query(
    'INSERT INTO "Request" (id, type, name, email, message, "expeditionId", status) VALUES ($1, $2::"RequestType", $3, $4, $5, $6, $7::"RequestStatus")',
    [id, type, name, email, 'Вопрос из E2E-теста.', expeditionId, status],
  )
  return id
}

export async function requestStatus(db: Queryable, id: string): Promise<string> {
  const { rows } = await db.query<{ status: string }>('SELECT status FROM "Request" WHERE id = $1', [id])
  return rows[0]?.status ?? 'missing'
}

// ─── e2e-p3c: expeditions ────────────────────────────────────────────────────────────────────

const MS_PER_DAY = 86_400_000
const EXPEDITION_START = '2099-12-20' // before the seeded [E2E] Expedition, which keeps its place in the admin list
const EXPEDITION_END = '2099-12-22'
const EXPEDITION_PRICE_KOPECKS = 9_000_000
const EXPEDITION_SPOTS = 8
const EXPEDITION_DIFFICULTY = 4
const TEAM_SORT_ORDER = 9999

/** The text a complete inserted expedition carries, for asserting the public page. */
export const EXPEDITION_CONTENT = {
  description: 'Описание E2E-экспедиции.',
  aboutTitle: 'О поездке E2E',
  aboutText: 'Текст о поездке E2E.',
  gallerySpecies: 'Вид птицы E2E',
  galleryAuthor: 'Автор фото E2E',
  checklistTitle: 'Что взять с собой E2E',
  ticketDescription: 'Проживание и питание E2E',
  included: 'Трансфер по маршруту E2E',
  excluded: 'Авиаперелёт E2E',
  dayTitle: (n: number) => `Наблюдения, день ${n} E2E`,
} as const

type OmittableField = 'excludedItems' | 'includedItems' | 'aboutTitle' | 'aboutText' | 'checklistItems' | 'galleryItems'

type InsertExpedition = {
  title: string
  status: WalkStatus
  /** true: everything publishing needs (3 days, a guide, a ticket type…); false: only what «Создать черновик» needs. */
  complete: boolean
  startsAt?: string
  endsAt?: string
  spots?: { total: number; left: number }
  withTickets?: boolean
  /** Publish-required fields to leave empty (complete only). */
  omit?: OmittableField[]
}

/** Inserts an expedition guided by the seeded «E2E Guide» (never P3_GUIDE), with one day per calendar day. */
export async function insertExpedition(
  db: Queryable,
  { title, status, complete, startsAt = EXPEDITION_START, endsAt = EXPEDITION_END, spots, withTickets = complete, omit = [] }: InsertExpedition,
) {
  const id = randomUUID()
  const slug = `e2e-p3-${id.slice(0, 8)}`
  const start = new Date(startsAt)
  const end = new Date(endsAt)
  const days = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY) + 1
  const keep = (field: OmittableField) => complete && !omit.includes(field)
  const total = spots?.total ?? (complete ? EXPEDITION_SPOTS : 0)
  const left = spots?.left ?? total

  await db.query(
    `INSERT INTO "Expedition" (id, slug, title, description, "startsAt", "endsAt", "totalSpots", "spotsLeft", status,
       "coverPhotoUrl", "coverPhotoCredit", "galleryItems", "checklistItems", "durationDays", "aboutTitle", "aboutText",
       difficulty, "includedItems", "excludedItems", "publishedAt", "coverPhotoAlt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::"EventStatus", $10, $11, $12::jsonb, $13::jsonb, $14, $15, $16, $17, $18, $19, $20, $21, now())`,
    [
      id, slug, title,
      complete ? EXPEDITION_CONTENT.description : '',
      start, end, total, left, status,
      complete ? COVER : '',
      complete ? 'Фото: E2E' : null,
      JSON.stringify(keep('galleryItems') ? [{ url: COVER, species: EXPEDITION_CONTENT.gallerySpecies, author: EXPEDITION_CONTENT.galleryAuthor }] : []),
      JSON.stringify(keep('checklistItems') ? [{ title: EXPEDITION_CONTENT.checklistTitle, text: 'Бинокль и тёплая куртка.' }] : []),
      days,
      keep('aboutTitle') ? EXPEDITION_CONTENT.aboutTitle : null,
      keep('aboutText') ? EXPEDITION_CONTENT.aboutText : null,
      complete ? EXPEDITION_DIFFICULTY : null,
      keep('includedItems') ? [EXPEDITION_CONTENT.included] : [],
      keep('excludedItems') ? [EXPEDITION_CONTENT.excluded] : [],
      status === 'DRAFT' ? null : new Date(),
      complete ? 'Обложка E2E' : null,
    ],
  )
  await db.query(
    'INSERT INTO "_ExpeditionToTeamMember" ("A", "B") VALUES ($1, (SELECT id FROM "TeamMember" WHERE name = $2 LIMIT 1))',
    [id, E2E_GUIDE_NAME],
  )
  if (withTickets) {
    await db.query(
      'INSERT INTO "ExpeditionTicketType" ("expeditionId", name, "priceKopecks", capacity, "sortOrder", description) VALUES ($1, $2, $3, $4, 0, $5)',
      [id, 'Стандартный', EXPEDITION_PRICE_KOPECKS, total, EXPEDITION_CONTENT.ticketDescription],
    )
  }
  if (complete) {
    for (let n = 1; n <= days; n++) {
      await db.query(
        'INSERT INTO "ExpeditionDay" (id, "expeditionId", "dayNumber", title, description, "photoUrl", "photoCredit") VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [randomUUID(), id, n, EXPEDITION_CONTENT.dayTitle(n), `Программа дня ${n}.`, COVER, 'Фото: E2E'],
      )
    }
  }
  return { id, slug }
}

export type ExpeditionRow = {
  id: string
  slug: string
  title: string
  description: string
  status: WalkStatus
  totalSpots: number
  spotsLeft: number
  durationDays: number | null
  createdBy: string | null
  publishedAt: Date | null
  publishedBy: string | null
}

const EXPEDITION_COLUMNS =
  'id, slug, title, description, status, "totalSpots", "spotsLeft", "durationDays", "createdBy", "publishedAt", "publishedBy"'

export async function expeditionById(db: Queryable, id: string): Promise<ExpeditionRow | null> {
  const { rows } = await db.query<ExpeditionRow>(`SELECT ${EXPEDITION_COLUMNS} FROM "Expedition" WHERE id = $1`, [id])
  return rows[0] ?? null
}

export async function expeditionByTitle(db: Queryable, title: string): Promise<ExpeditionRow | null> {
  const { rows } = await db.query<ExpeditionRow>(`SELECT ${EXPEDITION_COLUMNS} FROM "Expedition" WHERE title = $1`, [title])
  return rows[0] ?? null
}

export async function expeditionChildren(db: Queryable, id: string): Promise<{
  days: { dayNumber: number; title: string }[]
  ticketTypes: { name: string; priceKopecks: number | null; description: string | null }[]
  guides: string[]
}> {
  const days = await db.query<{ dayNumber: number; title: string }>(
    'SELECT "dayNumber", title FROM "ExpeditionDay" WHERE "expeditionId" = $1 ORDER BY "dayNumber"', [id])
  const ticketTypes = await db.query<{ name: string; priceKopecks: number | null; description: string | null }>(
    'SELECT name, "priceKopecks", description FROM "ExpeditionTicketType" WHERE "expeditionId" = $1 ORDER BY "sortOrder", id', [id])
  const guides = await db.query<{ name: string }>(
    'SELECT t.name FROM "_ExpeditionToTeamMember" g JOIN "TeamMember" t ON t.id = g."B" WHERE g."A" = $1 ORDER BY t.name', [id])
  return { days: days.rows, ticketTypes: ticketTypes.rows, guides: guides.rows.map((g) => g.name) }
}

/** A team member a test can tick as a guide; tagged by its name, so cleanupTag removes it. */
export async function insertTeamMember(db: Queryable, name: string): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO "TeamMember" (name, "photoUrl", "profileLinks", "sortOrder") VALUES ($1, $2, $3, $4) RETURNING id',
    [name, COVER, [], TEAM_SORT_ORDER],
  )
  return rows[0].id
}

export async function requestByEmail(db: Queryable, email: string): Promise<{ type: string; status: string; expeditionId: string | null } | null> {
  const { rows } = await db.query<{ type: string; status: string; expeditionId: string | null }>(
    'SELECT type, status, "expeditionId" FROM "Request" WHERE email = $1', [email])
  return rows[0] ?? null
}
