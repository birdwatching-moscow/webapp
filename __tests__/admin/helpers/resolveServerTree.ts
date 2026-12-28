import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'

type AsyncComponent = (props: Record<string, unknown>) => Promise<ReactNode>

const isAsyncComponent = (type: unknown): type is AsyncComponent =>
  typeof type === 'function' && type.constructor?.name === 'AsyncFunction'

/**
 * Test-only: jsdom can't render async Server Components. This awaits a page and, recursively,
 * every async component in its tree (e.g. sections streamed inside <Suspense>), returning a tree
 * RTL can render. Sync and Client Components are left to React. Errors (notFound, redirect) propagate.
 */
export async function resolveServerTree(node: ReactNode | Promise<ReactNode>): Promise<ReactNode> {
  const resolved = await node
  if (Array.isArray(resolved)) return Promise.all(resolved.map(n => resolveServerTree(n as ReactNode)))
  if (!isValidElement(resolved)) return resolved

  const el = resolved as ReactElement<Record<string, unknown>>
  if (isAsyncComponent(el.type)) return resolveServerTree(el.type(el.props))
  if (el.props.children === undefined) return el

  const children = await resolveServerTree(el.props.children as ReactNode)
  return cloneElement(el, undefined, ...(Array.isArray(children) ? children : [children]))
}
