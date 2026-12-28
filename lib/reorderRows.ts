import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import type { RowOrder } from '@/utils/rowOrder'

// Server only (imports Prisma). Client code uses utils/rowOrder directly.
export { idsToOrder, type RowOrder } from '@/utils/rowOrder'

/**
 * Writes every row's position in one transaction, so a list is never left half
 * reordered. `update` builds the per-row write for the caller's own model/column.
 */
export const reorderRows = <T>(
  rows: RowOrder[],
  update: (id: number, order: number) => Prisma.PrismaPromise<T>,
): Promise<T[]> => prisma.$transaction(rows.map(({ id, order }) => update(id, order)))
