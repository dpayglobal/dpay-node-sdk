import { DPayValueError } from '../errors.js'
import type { ApiRequest, ApiResponse } from '../http/types.js'
import { PANEL } from '../internal/base-urls.js'
import { dataObject } from '../internal/connect-input.js'
import { type Operation, decodeRecordOrFail } from '../internal/operation.js'
import type { Data } from './fields.js'

export const PARTNER_API = '/api/partner/v1'

/** Position in a cursor list. */
export interface CursorParams {
  /** Page size, up to 200 (the API defaults to 50). */
  perPage?: number
  /** `nextCursor` of the previous page; without it (or with null) the first page. */
  cursor?: string | null
}

/** Partner API request that reads: no body. */
export function getOperation<T>(path: string, parse: (data: Data) => T): Operation<T> {
  return partnerOperation('GET', path, parse)
}

/** Partner API request with a JSON body, sent as given: an absent (or undefined) key is not sent, null is. */
export function writeOperation<T>(
  method: 'POST' | 'PATCH',
  path: string,
  data: object,
  parse: (data: Data) => T,
): Operation<T> {
  return { ...partnerOperation(method, path, parse), body: dataObject(data) }
}

/** Partner API request that removes: no body. */
export function deleteOperation<T>(path: string, parse: (data: Data) => T): Operation<T> {
  return partnerOperation('DELETE', path, parse)
}

function partnerOperation<T>(
  method: ApiRequest['method'],
  path: string,
  parse: (data: Data) => T,
): Operation<T> {
  return {
    method,
    host: PANEL,
    path: PARTNER_API + path,
    parse: (response: ApiResponse) => parse(decodeRecordOrFail(response)),
  }
}

/**
 * The path with a query built from `params` (`names`: parameter name in the SDK to its name in the API). Undefined
 * and null are left out; a name outside `names` throws, because it would be silently ignored.
 */
export function withQuery(path: string, params: object, names: Readonly<Record<string, string>>): string {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    const field = Object.hasOwn(names, name) ? names[name] : undefined
    if (field === undefined) throw new DPayValueError(`Unknown parameter "${name}"`)
    if (value !== undefined && value !== null) query.set(field, String(value))
  }
  return query.size === 0 ? path : `${path}?${query}`
}
