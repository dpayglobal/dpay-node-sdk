import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  AccessDeniedError,
  ApiError,
  ApiServerError,
  AuthenticationError,
  ConnectClient,
  DPayValueError,
  InvalidRequestError,
  NotFoundError,
  PaymentRejectedError,
  RateLimitError,
  SignatureVerificationError,
  WebhookEventType,
  WebhookVerifier,
} from '../../src/index.js'
import type { ApiRequest } from '../../src/index.js'
import { MockHttpClient } from '../../src/testing.js'
import { METHODS, run } from './calls.js'
import { EVENT_OBJECTS, SHAPES, toApi } from './models.js'

/**
 * Runs tests/fixtures/connect_vectors.json, the cases shared by all dpay SDKs (format: `_format` in the file).
 * `CONNECT_VECTORS` points the runner to another file, to check that a changed case fails.
 */

type Data = Record<string, unknown>

interface Exchange {
  request: {
    method: string
    host: string
    path: string
    query: Record<string, string>
    headers: Record<string, string>
    body: unknown
  }
  response: { status: number; headers: Record<string, string>; body?: unknown; raw_body?: string }
}

interface Case {
  name: string
  call: { service: string; method: string; args: Data }
  exchanges: Exchange[]
  expect: { result?: unknown; derived?: Data; error?: Data & { class: string } }
}

interface Delivery {
  name: string
  headers: Record<string, string>
  raw_body: string
  secrets: string[]
  expect: {
    id: string
    type: string
    livemode: boolean
    service: string | null
    merchant_ref: string | null
    object_type: string
    object: Data
    error?: { class: string }
  }
}

interface Vectors {
  api_key: string
  api_keys: { valid: string[]; invalid: string[] }
  cases: Case[]
  webhooks: {
    now: number
    event_types: { partner: string[]; merchant: string[] }
    deliveries: Delivery[]
  }
}

const FILE = process.env.CONNECT_VECTORS ?? new URL('../fixtures/connect_vectors.json', import.meta.url)
const VECTORS = JSON.parse(readFileSync(FILE, 'utf8')) as Vectors

const ERRORS: Readonly<Record<string, unknown>> = {
  value_error: DPayValueError,
  api_error: ApiError,
  authentication_error: AuthenticationError,
  access_denied_error: AccessDeniedError,
  not_found_error: NotFoundError,
  invalid_request_error: InvalidRequestError,
  rate_limit_error: RateLimitError,
  api_server_error: ApiServerError,
  payment_rejected_error: PaymentRejectedError,
  signature_verification_error: SignatureVerificationError,
}

const DERIVED: Readonly<Record<string, string>> = {
  is_final: 'isFinal',
  is_succeeded: 'isSucceeded',
  is_failed: 'isFailed',
  is_pending: 'isPending',
  is_idempotent_replay: 'isIdempotentReplay',
  is_paid: 'isPaid',
  is_inline_processing: 'isInternalProcessing',
  is_simulated: 'isSimulated',
  is_complete: 'isComplete',
  has_more: 'hasMore',
  redirect_url: 'redirectUrl',
}

function named<T extends { name: string }>(items: T[]): Array<[string, T]> {
  return items.map((item) => [item.name, item])
}

describe('shared dpay Connect vectors', () => {
  it.each(named(VECTORS.cases))('%s', async (_name, vector) => {
    const http = new MockHttpClient()
    for (const { response } of vector.exchanges) {
      if (response.raw_body !== undefined)
        http.queueText(response.status, response.raw_body, response.headers)
      else http.queueJson(response.status, response.body, response.headers)
    }
    const client = new ConnectClient({ apiKey: VECTORS.api_key, httpClient: http })
    const name = `${vector.call.service}.${vector.call.method}`

    const outcome = await run(client, name, vector.call.args).then(
      (result) => ({ result, error: null }),
      (error: unknown) => ({ result: null, error }),
    )

    if (vector.expect.error !== undefined) {
      assertError(vector.expect.error, outcome.error)
    } else {
      if (outcome.error !== null) throw outcome.error
      assertResult(name, vector.expect, outcome.result)
    }
    expect(http.requests).toHaveLength(vector.exchanges.length)
    vector.exchanges.forEach(({ request }, index) =>
      assertRequest(request, http.requests[index] as ApiRequest),
    )
  })

  it('has a case for every method of every service', () => {
    const client = new ConnectClient({ apiKey: VECTORS.api_key, httpClient: new MockHttpClient() })
    const methods = Object.entries(client)
      .filter(([, service]) => typeof service === 'object')
      .flatMap(([name, service]) =>
        Object.getOwnPropertyNames(Object.getPrototypeOf(service))
          .filter((method) => method !== 'constructor')
          .map((method) => `${name}.${method}`),
      )
      .sort()
    const covered = new Set(VECTORS.cases.map(({ call }) => `${call.service}.${call.method}`))

    expect([...covered].sort()).toEqual(methods)
    expect([...METHODS].sort()).toEqual(methods)
    expect(Object.keys(SHAPES).sort()).toEqual(methods)
  })
})

describe('shared dpay Connect API keys', () => {
  it.each(VECTORS.api_keys.valid)('accepts %j', (apiKey) => {
    expect(new ConnectClient({ apiKey })).toBeInstanceOf(ConnectClient)
  })

  it.each(VECTORS.api_keys.invalid)('rejects %j', (apiKey) => {
    const error = caught(() => new ConnectClient({ apiKey }))
    expect(error).toBeInstanceOf(DPayValueError)
    if (apiKey !== '') expect((error as Error).message).not.toContain(apiKey)
  })
})

describe('shared dpay Connect webhooks', () => {
  it.each(named(VECTORS.webhooks.deliveries))('%s', (_name, delivery) => {
    const { expect: expected } = delivery
    const construct = () =>
      WebhookVerifier.constructEvent(delivery.raw_body, delivery.headers, delivery.secrets, {
        toleranceSeconds: 300,
        now: VECTORS.webhooks.now,
      })
    if (expected.error !== undefined) {
      expect((caught(construct) as object).constructor).toBe(ERRORS[expected.error.class])
      return
    }

    const event = construct()
    expect({
      id: event.id,
      type: event.type,
      livemode: event.livemode,
      service: event.service,
      merchant_ref: event.merchantRef,
      object_type: event.objectType,
    }).toEqual({
      id: expected.id,
      type: expected.type,
      livemode: expected.livemode,
      service: expected.service,
      merchant_ref: expected.merchant_ref,
      object_type: expected.object_type,
    })
    expect(Object.keys(EVENT_OBJECTS)).toContain(expected.object_type)
    for (const [type, [key, shape]] of Object.entries(EVENT_OBJECTS)) {
      const object = (event as unknown as Data)[key]
      if (type !== expected.object_type) {
        expect(object, key).toBeNull()
        continue
      }
      assertSubset(
        expected.object,
        toApi(object, shape, (amount) => amount.minor),
        'object',
      )
      expect((object as { raw: unknown }).raw).toBe(event.object)
    }
  })

  it('lists the event types', () => {
    expect(WebhookEventType.PARTNER).toEqual(VECTORS.webhooks.event_types.partner)
    expect(WebhookEventType.MERCHANT).toEqual(VECTORS.webhooks.event_types.merchant)
  })
})

function assertResult(name: string, expected: Case['expect'], result: unknown): void {
  const shape = SHAPES[name]
  if (shape === undefined) throw new Error(`No shape of ${name}`)
  let actual = toApi(result, shape, (amount) => amount.minor / 100)
  if (Array.isArray(result) && !Array.isArray(expected.result)) {
    // The method returns the list itself, the vector has it under the key of the response
    actual = Object.fromEntries(Object.keys(expected.result as Data).map((key) => [key, actual]))
  }
  assertSubset(expected.result, actual, 'result')

  for (const [helper, value] of Object.entries(expected.derived ?? {})) {
    const model = (name === 'merchants.settlement' ? (result as { meta: unknown }).meta : result) as Data
    const key = DERIVED[helper]
    if (key === undefined) throw new Error(`Unknown helper ${helper}`)
    expect(model[key], helper).toBe(value)
  }
}

function assertError(expected: Data & { class: string }, error: unknown): void {
  const errorClass = ERRORS[expected.class]
  expect(errorClass).toBeDefined()
  expect(error, 'Expected an error').not.toBeNull()
  expect((error as Error).constructor, String(error)).toBe(errorClass)
  expect((error as DPayValueError).type).toBe(expected.class)
  if (!(error instanceof ApiError)) {
    expect(Object.keys(expected)).toEqual(['class'])
    return
  }
  const actual: Data = {
    class: error.type,
    status: error.httpStatus,
    code: error.errorCode,
    message: error.message,
    fields: error.fieldErrors,
    transaction_id: error.transactionId,
    retry_after: error instanceof RateLimitError ? error.retryAfter : null,
    is_idempotent_replay: error instanceof PaymentRejectedError && error.isIdempotentReplay,
  }
  for (const [key, value] of Object.entries(expected)) {
    expect(Object.keys(actual)).toContain(key)
    expect(actual[key], key).toStrictEqual(value)
  }
}

function assertRequest(expected: Exchange['request'], request: ApiRequest): void {
  const url = new URL(request.url)
  expect(url.protocol).toBe('https:')
  expect({
    method: request.method,
    host: url.host,
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
  }).toEqual({ method: expected.method, host: expected.host, path: expected.path, query: expected.query })
  expect(request.url.includes('?')).toBe(Object.keys(expected.query).length > 0)

  const headers = request.headers
  expect(headers.Authorization).toBe(`Bearer ${VECTORS.api_key}`)
  expect(headers.Accept).toBe('application/json')
  for (const name of ['On-Behalf-Of', 'Idempotency-Key']) {
    expect(headers[name], name).toBe(expected.headers[name])
  }
  expect(Object.keys(expected.headers).filter((name) => headers[name] === undefined)).toEqual([])

  if (expected.body === null) {
    expect(request.body).toBeNull()
    expect(headers).not.toHaveProperty('Content-Type')
  } else {
    // toStrictEqual tells {} from [] and a null from an absent key
    expect(JSON.parse(request.body ?? 'null')).toStrictEqual(expected.body)
    expect(headers['Content-Type']).toBe('application/json')
  }
}

/** Compares only the expected keys of objects; lists as a whole. */
function assertSubset(expected: unknown, actual: unknown, path: string): void {
  if (Array.isArray(expected)) {
    expect(Array.isArray(actual), path).toBe(true)
    expect(actual, path).toHaveLength(expected.length)
    expected.forEach((item, index) => assertSubset(item, (actual as unknown[])[index], `${path}.${index}`))
  } else if (typeof expected === 'object' && expected !== null) {
    expect(typeof actual === 'object' && actual !== null && !Array.isArray(actual), path).toBe(true)
    for (const [key, value] of Object.entries(expected)) {
      expect(Object.keys(actual as object), path).toContain(key)
      assertSubset(value, (actual as Data)[key], `${path}.${key}`)
    }
  } else {
    expect(actual, path).toBe(expected)
  }
}

function caught(action: () => unknown): unknown {
  try {
    action()
  } catch (error) {
    return error
  }
  throw new Error('Expected an error')
}
