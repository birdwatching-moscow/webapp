const LINK = /\[([^\]]*)\]\([^)]*\)/g
const STRONG = /(\*\*|__)(.+?)\1/g
const EM_STAR = /\*(?!\s)([^*\n]+?)\*/g
// Underscores only at word edges, so names like birdwatching_moscow stay intact.
const EM_UNDERSCORE = /(^|[^\p{L}\p{N}_])_(?!\s)([^_\n]+?)_(?![\p{L}\p{N}_])/gu
const LIST_MARKER = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm

/**
 * Plain text of an FAQ answer written in the limited markdown the FAQ page renders
 * (links, **bold**, *italic*, lists): link text without its URL, no emphasis marks,
 * no list markers, line breaks kept.
 */
export const markdownToPlainText = (markdown: string): string =>
  markdown
    .replace(LINK, '$1')
    .replace(LIST_MARKER, '')
    .replace(STRONG, '$2')
    .replace(EM_STAR, '$1')
    .replace(EM_UNDERSCORE, '$1$2')
    .trim()
