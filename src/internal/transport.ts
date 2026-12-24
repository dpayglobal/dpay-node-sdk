import { validateTimeoutMs } from '../config.js'
import type { RequestOptions, TransportConfig } from '../config.js'
import { DPayError, DPayValueError, TransportError } from '../errors.js'
import type { ApiRequest, ApiResponse, HttpClient } from '../http/types.js'
import { SDK_VERSION } from '../version.js'
import { type ApiKey, REDACTED } from './api-key.js'
import { mapError } from './error-mapper.js'
import type { Operation } from './operation.js'
import { phpJsonEncode } from './php.js'
import { hasControlCharacters } from './validation.js'

const USER_AGENT = `dpay-node-sdk/${SDK_VERSION} node/${process.versions.node}`
const REDACTED_KEYS = ['checksum', 'encryptedCardData', 'xPayToken']
const HEADER_NAME = /^[A-Za-z0-9-]+$/

/**
 * JSON over HTTP shared by the merchant client (`ApiRequestor`) and the Connect client: SDK headers, body encoding,
 * hooks, timeouts and error mapping. The state is in `#private` fields, which `util.inspect()` does not show.
 */
export class HttpTransport {
  readonly #config: TransportConfig
  readonly #httpClient: HttpClient
  readonly #apiKey: ApiKey | null

  /** @param apiKey partner API key of `ConnectClient`, sent in `Authorization` */
  constructor(config: TransportConfig, httpClient: HttpClient, apiKey: ApiKey | null = null) {
    this.#config = config
    this.#httpClient = httpClient
    this.#apiKey = apiKey
  }

  async execute<T>(operation: Operation<T>, options?: RequestOptions): Promise<T> {
    const request = this.buildRequest(operation, options)
    this.notify(() => this.#config.onRequest?.(redactRequest(request)))

    let response: ApiResponse
    try {
      response = await this.#httpClient.request(request)
    } catch (error) {
      const failure =
        error instanceof DPayError ? error : new TransportError('HTTP request failed', { cause: error })
      // Errors of a custom HTTP client often keep the request with its headers
      throw this.#apiKey?.withoutKey(failure) ?? failure
    }

    this.notify(() =>
      this.#config.onResponse?.({ status: response.status, url: request.url, body: response.body }),
    )

    if (operation.raiseForStatus !== false && response.status >= 400) throw mapError(response)
    return operation.parse(response)
  }

  private buildRequest<T>(operation: Operation<T>, options?: RequestOptions): ApiRequest {
    const url = this.#config.baseUrls.resolve(operation.host) + operation.path
    const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': USER_AGENT }
    for (const [name, value] of Object.entries(operation.headers ?? {})) {
      // Names and values must not be able to inject further headers
      if (!HEADER_NAME.test(name) || typeof value !== 'string' || hasControlCharacters(value)) {
        throw new DPayValueError(`Invalid request header "${name}"`)
      }
      headers[name] = value
    }
    let body: string | null = null
    if (operation.body !== undefined) {
      headers['Content-Type'] = 'application/json'
      try {
        body = phpJsonEncode(operation.body)
      } catch (error) {
        throw new TransportError('Unable to encode request body as JSON', {
          cause: error,
        })
      }
    }
    const signal = this.resolveSignal(options)
    this.#apiKey?.authorize(headers)
    return { method: operation.method, url, headers, body, signal }
  }

  private resolveSignal(options?: RequestOptions): AbortSignal {
    const timeout = AbortSignal.timeout(validateTimeoutMs(options?.timeout ?? this.#config.timeout))
    return options?.signal === undefined ? timeout : AbortSignal.any([options.signal, timeout])
  }

  private notify(emit: () => unknown): void {
    let outcome: unknown
    try {
      outcome = emit()
    } catch {
      return
    }
    if (isThenable(outcome)) outcome.then(noop, noop)
  }
}

function noop(): void {}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' && value !== null && typeof (value as { then?: unknown }).then === 'function'
  )
}

function redactRequest(request: ApiRequest): {
  method: string
  url: string
  headers: Readonly<Record<string, string>>
  body: string | null
} {
  return {
    method: request.method,
    url: request.url,
    headers: redactHeaders(request.headers),
    body: redactBody(request.body),
  }
}

function redactHeaders(headers: Readonly<Record<string, string>>): Record<string, string> {
  return Object.hasOwn(headers, 'Authorization') ? { ...headers, Authorization: REDACTED } : { ...headers }
}

function redactBody(body: string | null): string | null {
  if (body === null) return null
  let decoded: unknown
  try {
    decoded = JSON.parse(body)
  } catch {
    return body
  }
  if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) return body
  try {
    return phpJsonEncode(redactValue(decoded))
  } catch {
    return body
  }
}

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactValue)
  if (typeof value !== 'object' || value === null) return value
  const redacted: Record<string, unknown> = {}
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    redacted[key] = REDACTED_KEYS.includes(key) ? REDACTED : redactValue(nested)
  }
  return redacted
}
