import type { Operation } from '../internal/operation.js'
import { type Data, objects } from './fields.js'
import { type CursorParams, getOperation, withQuery } from './partner-api.js'

/** One page of a cursor list (onboardings, merchants, transactions, settlements), newest first. */
export interface CursorPage<T> {
  readonly items: readonly T[]
  /** `cursor` of the next `list()` call; null on the last page. */
  readonly nextCursor: string | null
  /** A next page exists. The current one can be empty all the same. */
  readonly hasMore: boolean
  readonly raw: Record<string, unknown>
}

/** Reads one page of the cursor list at `path`. */
export function listOperation<T>(
  path: string,
  params: CursorParams,
  parseItem: (item: Data) => T,
): Operation<CursorPage<T>> {
  const url = withQuery(path, params, { perPage: 'per_page', cursor: 'cursor' })
  return getOperation(url, (data) => parseCursorPage(data, parseItem))
}

function parseCursorPage<T>(data: Data, parseItem: (item: Data) => T): CursorPage<T> {
  const next = data.next_cursor
  const nextCursor = typeof next === 'string' && next !== '' ? next : null
  return Object.freeze({
    items: objects(data, 'data', parseItem),
    nextCursor,
    hasMore: nextCursor !== null,
    raw: data,
  })
}

/** All items from the page at `params.cursor` on. The next page is requested only when the caller gets to it. */
export async function* iteratePages<T>(
  params: CursorParams,
  fetchPage: (params: CursorParams) => Promise<CursorPage<T>>,
): AsyncGenerator<T, void> {
  let page = await fetchPage(params)
  yield* page.items
  while (page.nextCursor !== null) {
    page = await fetchPage({ ...params, cursor: page.nextCursor })
    yield* page.items
  }
}
