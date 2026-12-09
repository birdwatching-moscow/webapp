export type SectionPosition = { id: string; top: number }

/**
 * Which section the reader is in: the last one whose top has scrolled up to
 * `offset` px from the viewport top. Before any has, the first one; at the very
 * bottom of the page, the last one (a short final section never reaches the top).
 */
export const pickActiveSection = (
  sections: SectionPosition[],
  offset: number,
  atBottom: boolean,
): string | null => {
  if (sections.length === 0) return null
  if (atBottom) return sections[sections.length - 1].id

  let active = sections[0].id
  for (const { id, top } of sections) {
    if (top <= offset) active = id
  }
  return active
}
