import { ApiServerError } from '../errors.js'
import type { ApiRequest, ApiResponse } from '../http/types.js'
import type { BaseUrlKey } from './base-urls.js'

export interface Operation<T> {
  readonly method: ApiRequest['method']
  readonly host: BaseUrlKey
  readonly path: string
  readonly parse: (response: ApiResponse) => T
  readonly body?: Record<string, unknown>
  /**
   * Extra request headers (for example `DigitalPayments-PSP-Message-ID`), sent after `Accept` and `User-Agent`.
   * Names must match `^[A-Za-z0-9-]+$`, values must not contain control characters.
   */
  readonly headers?: Readonly<Record<string, string>>
  readonly raiseForStatus?: boolean
}

export function decodeJsonOrFail(response: ApiResponse): unknown {
  const data = response.decodeJson()
  if (data === null) throw unexpectedResponse('Invalid JSON in API response', response)
  return data
}

/** The API answered with a body the SDK cannot use. */
export function unexpectedResponse(message: string, response: ApiResponse): ApiServerError {
  return new ApiServerError(message, response.status, null, {}, response.body)
}

export function decodeRecordOrFail(response: ApiResponse): Record<string, unknown> {
  const data = decodeJsonOrFail(response)
  return typeof data === 'object' && data !== null && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : {}
}

export function decodeArrayOrFail(response: ApiResponse): unknown[] {
  const data = decodeJsonOrFail(response)
  return Array.isArray(data) ? data : []
}
