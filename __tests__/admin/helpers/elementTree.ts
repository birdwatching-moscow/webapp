import { isValidElement, type ReactElement, type ReactNode } from 'react'

export type TreeElement = ReactElement<Record<string, unknown>>
export type Found = { el: TreeElement; ancestors: TreeElement[] }

/**
 * Walks a React element tree returned by an async Server Component WITHOUT rendering it:
 * follows `props.children` only, never calls function components. Lets tests inspect the
 * page shell (Suspense boundaries, keys, fallbacks) while the streamed sections stay unexecuted.
 */
const collect = (node: ReactNode, ancestors: TreeElement[], out: Found[]): Found[] => {
  if (Array.isArray(node)) {
    node.forEach(n => collect(n as ReactNode, ancestors, out))
    return out
  }
  if (!isValidElement(node)) return out
  const el = node as TreeElement
  out.push({ el, ancestors })
  collect(el.props.children as ReactNode, [...ancestors, el], out)
  return out
}

export const findAll = (tree: ReactNode, predicate: (el: TreeElement) => boolean): Found[] =>
  collect(tree, [], []).filter(f => predicate(f.el))

export const ofType = (type: unknown) => (el: TreeElement) => el.type === type

export const contains = (root: TreeElement, predicate: (el: TreeElement) => boolean): boolean =>
  findAll(root.props.children as ReactNode, predicate).length > 0

export const textOf = (el: TreeElement): string => {
  const walk = (n: ReactNode): string => {
    if (typeof n === 'string' || typeof n === 'number') return String(n)
    if (Array.isArray(n)) return n.map(walk).join('')
    if (isValidElement(n)) return walk((n as TreeElement).props.children as ReactNode)
    return ''
  }
  return walk(el.props.children as ReactNode)
}

export const withTimeout = <T,>(p: Promise<T>, ms: number, what: string): Promise<T> =>
  Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} did not resolve within ${ms}ms`)), ms)),
  ])
