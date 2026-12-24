import { inspect } from 'node:util'
import { describe, expect, it, vi } from 'vitest'
import {
  ApiResponse,
  ConnectClient,
  type ConnectClientOptions,
  DPayValueError,
  type HttpClient,
  type RequestHookContext,
  SDK_VERSION,
  TransportError,
} from '../../src/index.js'
import type { ApiRequest } from '../../src/index.js'
import { MockHttpClient } from '../../src/testing.js'

const KEY = 'dp_test_ExampleKey00000000000000000000000001'
const SECRET_PART = 'ExampleKey'
const EMPTY_PAGE = { data: [], next_cursor: null }

/** Everything a log, a debugger or an error tracker could print of a value. */
function dumps(value: unknown): string {
  const deep = { depth: null, showHidden: true, maxArrayLength: null, maxStringLength: null }
  return [
    inspect(value),
    inspect(value, deep),
    inspect(value, { ...deep, customInspect: false }),
    String(value),
    JSON.stringify(value),
    value instanceof Error ? value.stack : '',
  ].join('\n')
}

function failing(fail: (request: ApiRequest) => unknown): HttpClient {
  return { request: (request) => Promise.reject(fail(request)) }
}

async function errorOf(httpClient: HttpClient): Promise<unknown> {
  const client = new ConnectClient({ apiKey: KEY, httpClient })
  return client.merchants.get('seller-1').then(
    () => null,
    (error: unknown) => error,
  )
}

describe('ConnectClient options', () => {
  it('needs only the API key and exposes the SDK version', () => {
    expect(new ConnectClient({ apiKey: KEY }).VERSION).toBe(SDK_VERSION)
  })

  it('takes the common options of DPayClient', async () => {
    const http = new MockHttpClient()
    http.queueJson(200, EMPTY_PAGE)
    const onResponse = vi.fn()
    const client = new ConnectClient({
      apiKey: KEY,
      httpClient: http,
      timeout: 5000,
      baseUrls: { panel: 'https://mock.local/' },
      onResponse,
    })
    await client.merchants.list()

    expect(http.lastRequest.url).toBe('https://mock.local/api/partner/v1/merchants')
    expect(onResponse).toHaveBeenCalledOnce()
  })

  it.each([
    [{}, 'Option "apiKey" is required'],
    [{ apiKey: 5 }, 'Option "apiKey" is required'],
    [{ apiKey: KEY, service: 'shop' }, 'Unknown option "service"'],
    [{ apiKey: KEY, secretHash: 'h' }, 'Unknown option "secretHash"'],
    [{ apiKey: KEY, timeout: 0 }, 'Option "timeout"'],
    [{ apiKey: KEY, httpClient: {} }, 'Option "httpClient"'],
    [{ apiKey: KEY, baseUrls: { nowhere: 'https://mock.local' } }, 'nowhere'],
  ])('rejects options case %#', (options, message) => {
    const create = () => new ConnectClient(options as unknown as ConnectClientOptions)
    expect(create).toThrow(DPayValueError)
    expect(create).toThrow(message)
  })

  it('honours the per-call signal', async () => {
    const http = new MockHttpClient()
    http.queueJson(200, EMPTY_PAGE)
    const signal = AbortSignal.abort()
    await new ConnectClient({ apiKey: KEY, httpClient: http }).merchants.list({}, { signal })
    expect(http.lastRequest.signal?.aborted).toBe(true)
  })
})

describe('partner API key', () => {
  it('is not in the error of an invalid key', () => {
    const create = () => new ConnectClient({ apiKey: `${KEY}x` })
    try {
      create()
    } catch (error) {
      expect(dumps(error)).not.toContain(SECRET_PART)
    }
    expect(create).toThrow(DPayValueError)
  })

  it('is sent, but not visible in dumps of the client and of the request', async () => {
    const http = new MockHttpClient()
    http.queueJson(200, EMPTY_PAGE)
    const client = new ConnectClient({ apiKey: KEY, httpClient: http })
    await client.merchants.list()

    expect(http.lastRequest.headers.Authorization).toBe(`Bearer ${KEY}`)
    expect(new Headers({ ...http.lastRequest.headers }).get('authorization')).toBe(`Bearer ${KEY}`)
    expect(dumps(http.lastRequest)).not.toContain(SECRET_PART)
    expect(JSON.parse(JSON.stringify(http.lastRequest)).headers).toMatchObject({
      Accept: 'application/json',
      Authorization: '[redacted]',
    })
    expect(dumps(client)).not.toContain(SECRET_PART)
  })

  it('is redacted for onRequest', async () => {
    const http = new MockHttpClient()
    http.queueJson(200, EMPTY_PAGE)
    const contexts: RequestHookContext[] = []
    const onRequest = (context: RequestHookContext) => contexts.push(context)
    await new ConnectClient({ apiKey: KEY, httpClient: http, onRequest }).merchants.list()

    expect(contexts[0]?.headers.Authorization).toBe('[redacted]')
    expect(JSON.stringify(contexts)).not.toContain(SECRET_PART)
    expect(http.lastRequest.headers.Authorization).toBe(`Bearer ${KEY}`)
  })

  it('is not in an API error', async () => {
    const http = new MockHttpClient()
    http.queueJson(401, { message: 'Unauthenticated.' })
    const error = await errorOf(http)
    expect(error).toMatchObject({ type: 'authentication_error' })
    expect(dumps(error)).not.toContain(SECRET_PART)
  })

  it('is removed from errors that keep the request, with the rest of the cause', async () => {
    const error = await errorOf(
      failing((request) => {
        const socketError = Object.assign(new Error(`write to ${request.headers.Authorization}`), {
          code: 'ECONNRESET',
        })
        return Object.assign(new Error('Request failed', { cause: socketError }), {
          name: 'AxiosError',
          code: 'ERR_NETWORK',
          config: { headers: { ...request.headers } },
        })
      }),
    )

    expect(error).toBeInstanceOf(TransportError)
    expect(dumps(error)).not.toContain(SECRET_PART)
    expect(error).toMatchObject({
      message: 'HTTP request failed',
      cause: {
        name: 'AxiosError',
        message: 'Request failed',
        code: 'ERR_NETWORK',
        cause: { message: 'write to Bearer [redacted]', code: 'ECONNRESET' },
      },
    })
  })

  it('is removed when the error keeps the request object itself', async () => {
    const error = await errorOf(failing((request) => Object.assign(new Error('failed'), { request })))
    const { cause } = error as { cause: object }
    expect(cause).toMatchObject({ message: 'failed' })
    expect(cause).not.toHaveProperty('request')
  })

  it('is removed from an SDK error thrown by a custom client', async () => {
    const error = await errorOf(
      failing((request) => new TransportError(`Failed with ${request.headers.Authorization}`)),
    )
    expect(error).toBeInstanceOf(TransportError)
    expect((error as Error).message).toBe('Failed with Bearer [redacted]')
    expect(dumps(error)).not.toContain(SECRET_PART)
  })

  it('is removed from a thrown value that is not an error', async () => {
    const error = await errorOf(failing((request) => String(request.headers.Authorization)))
    expect((error as { cause: Error }).cause.message).toBe('Bearer [redacted]')
  })

  it('leaves an error without the key as it was', async () => {
    const cause = Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })
    expect(((await errorOf(failing(() => cause))) as Error).cause).toBe(cause)
    const own = new TransportError('timeout')
    expect(await errorOf(failing(() => own))).toBe(own)
  })
})

describe('iterators', () => {
  const page = (refs: string[], next: string | null) => ({
    data: refs.map((ref) => ({ ref })),
    next_cursor: next,
  })

  it('fetches the next page only when it is needed', async () => {
    const http = new MockHttpClient()
    http.queueJson(200, page(['a', 'b'], 'c1'))
    http.queueJson(200, page(['c'], null))
    const iterator = new ConnectClient({ apiKey: KEY, httpClient: http }).merchants.iterate({ perPage: 2 })
    expect(http.requests).toHaveLength(0)

    const refs: Array<string | null> = []
    for await (const merchant of iterator) {
      expect(http.requests).toHaveLength(refs.length < 2 ? 1 : 2)
      refs.push(merchant.ref)
    }

    expect(refs).toEqual(['a', 'b', 'c'])
    expect(http.requests.map((request) => new URL(request.url).search)).toEqual([
      '?per_page=2',
      '?per_page=2&cursor=c1',
    ])
  })

  it('goes on after an empty page and stops when the caller stops', async () => {
    const http = new MockHttpClient()
    http.queueJson(200, page([], 'c1'))
    http.queueJson(200, page(['a', 'b'], 'c2'))
    const client = new ConnectClient({ apiKey: KEY, httpClient: http })

    for await (const onboarding of client.onboarding.iterate()) {
      expect(onboarding.ref).toBe('a')
      break
    }
    expect(http.requests).toHaveLength(2)
  })

  it('passes the request options to every page', async () => {
    const signals: Array<AbortSignal | undefined> = []
    const http: HttpClient = {
      request: (request) => {
        signals.push(request.signal)
        const body = JSON.stringify(page(['a'], signals.length < 2 ? 'c1' : null))
        return Promise.resolve(new ApiResponse(200, {}, body))
      },
    }
    const signal = AbortSignal.abort()
    const settlements = new ConnectClient({ apiKey: KEY, httpClient: http }).merchants.iterateSettlements(
      'seller-1',
      {},
      { signal },
    )
    for await (const _settlement of settlements);
    expect(signals.map((item) => item?.aborted)).toEqual([true, true])
  })
})
