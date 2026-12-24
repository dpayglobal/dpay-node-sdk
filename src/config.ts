import { DPayValueError } from './errors.js'
import type { HttpClient } from './http/types.js'
import { BaseUrls } from './internal/base-urls.js'

/** Option names common to `DPayClient` and `ConnectClient`. */
export const COMMON_OPTIONS = ['timeout', 'httpClient', 'baseUrls', 'onRequest', 'onResponse'] as const

const KNOWN_OPTIONS = ['service', 'secretHash', ...COMMON_OPTIONS]

function ownOption<T extends object, K extends keyof T>(options: T, key: K): T[K] | undefined {
  return Object.hasOwn(options, key) ? options[key] : undefined
}

/** Default HTTP timeout in milliseconds. */
export const DEFAULT_TIMEOUT = 30_000

const TIMEOUT_MESSAGE = 'Option "timeout" must be a positive integer number of milliseconds'

/**
 * Validates a timeout expressed in milliseconds, throwing `DPayValueError` when it is
 * not a positive integer. Shared by `Config.fromOptions`, for the configured timeout,
 * and by the per-call `RequestOptions.timeout`, so both are held to the same rule and
 * report the same message.
 */
export function validateTimeoutMs(timeout: number): number {
  if (!Number.isInteger(timeout) || timeout < 1) {
    throw new DPayValueError(TIMEOUT_MESSAGE)
  }
  return timeout
}

/** Per-call overrides accepted as the last argument of every service method. */
export interface RequestOptions {
  /** Cancels the call. Combined with the configured timeout. */
  signal?: AbortSignal
  /** Timeout for this call only, in milliseconds. */
  timeout?: number
}

/** What `onRequest` receives. The checksum, card data and the partner API key are already redacted. */
export interface RequestHookContext {
  readonly method: string
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
  readonly body: string | null
}

/** What `onResponse` receives. */
export interface ResponseHookContext {
  readonly status: number
  readonly url: string
  readonly body: string
}

/** Options common to `DPayClient` and `ConnectClient`. */
export interface CommonClientOptions {
  /** HTTP timeout in milliseconds. Defaults to 30000. */
  timeout?: number
  /** Custom transport for proxying, retries or tests. */
  httpClient?: HttpClient
  /** Overrides for the `apiPayments`, `panel` and `gateway` hosts. */
  baseUrls?: Record<string, string>
  /** Called before every request, with the checksum, card data and the partner API key redacted. */
  onRequest?: (context: RequestHookContext) => void
  /** Called after every response that reached the SDK. */
  onResponse?: (context: ResponseHookContext) => void
}

/** Options accepted by `new DPayClient(...)`. */
export interface DPayClientOptions extends CommonClientOptions {
  /** Payment point name from panel.dpay.pl. */
  service: string
  /** Secret Hash key from panel.dpay.pl. Never expose it to a browser. */
  secretHash: string
}

/** The validated common options - everything a transport needs. */
export interface TransportConfig {
  readonly timeout: number
  readonly httpClient: HttpClient | null
  readonly baseUrls: BaseUrls
  readonly onRequest: ((context: RequestHookContext) => void) | null
  readonly onResponse: ((context: ResponseHookContext) => void) | null
}

/** A copy of the own options, so that a polluted prototype adds nothing. Throws on a name outside `known`. */
export function ownOptions<T extends object>(options: T, known: readonly string[]): Partial<T> {
  const snapshot = Object.fromEntries(Object.entries(options)) as Partial<T>
  for (const key of Object.keys(snapshot)) {
    if (!known.includes(key)) throw new DPayValueError(`Unknown option "${key}"`)
  }
  return snapshot
}

/** Validates the options common to both clients. */
export function transportConfig(snapshot: Partial<CommonClientOptions>): TransportConfig {
  const timeout = validateTimeoutMs(ownOption(snapshot, 'timeout') ?? DEFAULT_TIMEOUT)

  const httpClient = ownOption(snapshot, 'httpClient') ?? null
  if (httpClient !== null && typeof httpClient.request !== 'function') {
    throw new DPayValueError('Option "httpClient" must implement HttpClient')
  }

  const overrides = ownOption(snapshot, 'baseUrls') ?? {}
  if (typeof overrides !== 'object' || overrides === null || Array.isArray(overrides)) {
    throw new DPayValueError('Option "baseUrls" must be an object')
  }
  for (const url of Object.values(overrides)) {
    if (typeof url !== 'string' || url === '') {
      throw new DPayValueError('Base URLs must be non-empty strings')
    }
  }

  for (const name of ['onRequest', 'onResponse'] as const) {
    const hook = ownOption(snapshot, name)
    if (hook !== undefined && typeof hook !== 'function') {
      throw new DPayValueError(`Option "${name}" must be a function`)
    }
  }

  return {
    timeout,
    httpClient,
    baseUrls: new BaseUrls(overrides),
    onRequest: ownOption(snapshot, 'onRequest') ?? null,
    onResponse: ownOption(snapshot, 'onResponse') ?? null,
  }
}

export class Config implements TransportConfig {
  readonly service: string
  readonly secretHash: string
  readonly timeout: number
  readonly httpClient: HttpClient | null
  readonly baseUrls: BaseUrls
  readonly onRequest: ((context: RequestHookContext) => void) | null
  readonly onResponse: ((context: ResponseHookContext) => void) | null

  private constructor(init: TransportConfig & { service: string; secretHash: string }) {
    this.service = init.service
    this.secretHash = init.secretHash
    this.timeout = init.timeout
    this.httpClient = init.httpClient
    this.baseUrls = init.baseUrls
    this.onRequest = init.onRequest
    this.onResponse = init.onResponse
    Object.freeze(this)
  }

  static fromOptions(options: DPayClientOptions): Config {
    const snapshot = ownOptions(options, KNOWN_OPTIONS)

    const service = ownOption(snapshot, 'service')
    if (typeof service !== 'string' || service === '') {
      throw new DPayValueError('Option "service" is required and must be a non-empty string')
    }

    const secretHash = ownOption(snapshot, 'secretHash')
    if (typeof secretHash !== 'string' || secretHash === '') {
      throw new DPayValueError('Option "secretHash" is required and must be a non-empty string')
    }

    return new Config({ service, secretHash, ...transportConfig(snapshot) })
  }
}
