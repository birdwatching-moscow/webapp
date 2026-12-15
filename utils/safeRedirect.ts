/** Any origin works: only "does the target stay on it" matters. */
const CHECK_ORIGIN = 'http://safe-redirect.invalid'
const LAST_C0_CONTROL = 0x1f
const DELETE = 0x7f

/** URL parsers silently drop tabs and newlines, so '/\t/evil.com' becomes '//evil.com'. */
const hasControlCharacter = (value: string): boolean =>
  [...value].some((char) => {
    const code = char.charCodeAt(0)
    return code <= LAST_C0_CONTROL || code === DELETE
  })

/** `target` if it is a path on this site, otherwise `fallback`. */
export function safeRedirect(target: string | null | undefined, fallback = '/'): string {
  if (!target) return fallback
  if (!target.startsWith('/') || target.startsWith('//') || target.includes('\\')) {
    return fallback
  }
  if (hasControlCharacter(target)) return fallback
  // Belt and braces: whatever the parser makes of it, it must stay on the same origin
  if (new URL(target, CHECK_ORIGIN).origin !== CHECK_ORIGIN) return fallback
  return target
}
