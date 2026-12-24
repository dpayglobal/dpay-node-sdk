import { describe, expect, it } from 'vitest'
import {
  AccessDeniedError,
  ApiError,
  ApiServerError,
  AuthenticationError,
  InvalidRequestError,
  NotFoundError,
  RateLimitError,
} from '../../src/errors.js'
import { ApiResponse } from '../../src/http/types.js'
import { mapError } from '../../src/internal/error-mapper.js'

const json = (status: number, body: unknown, headers: Record<string, string> = {}): ApiResponse =>
  new ApiResponse(status, headers, JSON.stringify(body))

describe('mapError', () => {
  it('reads X-RateLimit-Reset of a 429', () => {
    const error = mapError(
      json(
        429,
        { message: 'Too Many Attempts.' },
        {
          'retry-after': '12',
          'x-ratelimit-limit': '60',
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': '1790503560',
        },
      ),
    ) as RateLimitError
    expect(error).toBeInstanceOf(RateLimitError)
    expect(error.retryAfter).toBe(12)
    expect(error.limit).toBe(60)
    expect(error.remaining).toBe(0)
    expect(error.reset).toBe(1790503560)
    expect((mapError(json(429, {})) as RateLimitError).reset).toBeNull()
  })

  it('carries the transaction id and the card decline of a Payments API error', () => {
    const error = mapError(
      new ApiResponse(
        400,
        {},
        '{"status":"failed","message":"Card payment declined","errors":{},"transactionId":"A75AEBB4-4B89-4834-AD43-EF442C133769",' +
          '"cardError":{"code":"payment_declined","declineCode":"51","declineMessage":"Insufficient funds or over credit limit"}}',
      ),
    )
    expect(error).toBeInstanceOf(InvalidRequestError)
    expect(error.transactionId).toBe('A75AEBB4-4B89-4834-AD43-EF442C133769')
    expect(error.cardError).toEqual({
      code: 'payment_declined',
      declineCode: '51',
      declineMessage: 'Insufficient funds or over credit limit',
    })
  })

  it('keeps the null fields of a card error', () => {
    const error = mapError(
      json(400, {
        status: 'failed',
        message: 'Declined',
        cardError: { code: 'payment_declined', declineCode: null, declineMessage: null },
      }),
    )
    expect(error.cardError).toEqual({ code: 'payment_declined', declineCode: null, declineMessage: null })
    expect(mapError(json(400, { cardError: { declineCode: 51 } })).cardError?.declineCode).toBe('51')
  })

  it('has no transaction context when the body carries none', () => {
    const error = mapError(json(400, { status: 'failed', message: 'Invalid checksum', errors: {} }))
    expect(error.transactionId).toBeNull()
    expect(error.cardError).toBeNull()
    expect(mapError(json(500, { transactionId: '' })).transactionId).toBeNull()
    expect(mapError(json(500, { transactionId: 42, cardError: 'x' })).transactionId).toBeNull()
    expect(mapError(json(404, { transactionId: 'T-1' })).transactionId).toBe('T-1')
    expect(mapError(json(429, { transactionId: 'T-1' })).transactionId).toBeNull()
  })

  it('maps every status to its class', () => {
    expect(mapError(json(401, {}))).toBeInstanceOf(AuthenticationError)
    expect(mapError(json(400, {}))).toBeInstanceOf(InvalidRequestError)
    expect(mapError(json(422, {}))).toBeInstanceOf(InvalidRequestError)
    expect(mapError(json(403, {}))).toBeInstanceOf(AccessDeniedError)
    expect(mapError(json(404, {}))).toBeInstanceOf(NotFoundError)
    expect(mapError(json(429, {}))).toBeInstanceOf(RateLimitError)
    expect(mapError(json(500, {}))).toBeInstanceOf(ApiServerError)
    expect(mapError(json(503, {}))).toBeInstanceOf(ApiServerError)
    const fallback = mapError(json(418, {}))
    expect(fallback).toBeInstanceOf(ApiError)
    expect(fallback.type).toBe('api_error')
  })

  it('prefers message over msg and falls back when neither is a string', () => {
    expect(mapError(json(400, { message: 'a', msg: 'b' })).message).toBe('a')
    expect(mapError(json(400, { msg: 'b' })).message).toBe('b')
    expect(mapError(json(400, { message: 42 })).message).toBe('Unexpected API error')
    expect(mapError(new ApiResponse(500, {}, 'not json')).message).toBe('Unexpected API error')
  })

  it('reads the business error code', () => {
    expect(mapError(json(403, { errorcode: 'err01' })).errorCode).toBe('err01')
    expect(mapError(json(403, { errorcode: 7 })).errorCode).toBeNull()
  })

  it('prefers code over errorcode and reads the reason', () => {
    expect(mapError(json(400, { code: 'NEW', errorcode: 'old' })).errorCode).toBe('NEW')
    expect(mapError(json(400, { code: 7, errorcode: 'old' })).errorCode).toBe('old')
    expect(mapError(json(400, { reason: 42 })).reason).toBeNull()
    expect(mapError(json(400, {})).reason).toBeNull()
  })

  it('maps the code and reason of cards and webhook errors', () => {
    const error = mapError(
      json(400, {
        success: false,
        status: 'error',
        code: 'WEBHOOK_URL_INVALID',
        reason: 'https_required',
        message: 'Invalid webhook URL: https_required',
      }),
    )
    expect(error).toBeInstanceOf(InvalidRequestError)
    expect(error.errorCode).toBe('WEBHOOK_URL_INVALID')
    expect(error.reason).toBe('https_required')
    expect(error.message).toBe('Invalid webhook URL: https_required')
  })

  it('maps a missing checksum to an authentication error', () => {
    const error = mapError(
      json(401, {
        success: false,
        status: 'error',
        code: 'CHECKSUM_REQUIRED',
        message: 'Missing service or checksum',
      }),
    )
    expect(error).toBeInstanceOf(AuthenticationError)
    expect(error.errorCode).toBe('CHECKSUM_REQUIRED')
  })

  it('accepts an empty errors list, the way the API encodes an empty map', () => {
    expect(mapError(json(400, { status: 'failed', message: 'x', errors: [] })).fieldErrors).toEqual({})
  })

  it('normalizes both field error formats into arrays', () => {
    expect(mapError(json(400, { errors: { value: 'is required' } })).fieldErrors).toEqual({
      value: ['is required'],
    })
    expect(mapError(json(422, { errors: { value: ['too low', 'not a number'] } })).fieldErrors).toEqual({
      value: ['too low', 'not a number'],
    })
    expect(mapError(json(422, { errors: ['first', 'second'] })).fieldErrors).toEqual({
      '0': ['first'],
      '1': ['second'],
    })
    expect(mapError(json(400, { errors: 'nope' })).fieldErrors).toEqual({})
    expect(mapError(json(400, { errors: { value: [1, {}, 'ok'] } })).fieldErrors).toEqual({
      value: ['1', 'ok'],
    })
  })

  it('reads rate limit headers', () => {
    const error = mapError(
      json(
        429,
        { message: 'slow down' },
        {
          'Retry-After': '30',
          'X-RateLimit-Limit': '100',
          'X-RateLimit-Remaining': '0',
        },
      ),
    ) as RateLimitError
    expect(error.retryAfter).toBe(30)
    expect(error.limit).toBe(100)
    expect(error.remaining).toBe(0)
  })

  it('leaves rate limit metadata null when the headers are absent', () => {
    const error = mapError(json(429, {})) as RateLimitError
    expect(error.retryAfter).toBeNull()
    expect(error.limit).toBeNull()
  })

  it('always keeps the raw body', () => {
    expect(mapError(new ApiResponse(500, {}, 'boom')).rawBody).toBe('boom')
  })

  it('treats non-numeric Retry-After as null', () => {
    const error = mapError(
      json(
        429,
        { message: 'slow down' },
        {
          'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT',
        },
      ),
    ) as RateLimitError
    expect(error.retryAfter).toBeNull()
  })

  it('treats numeric Retry-After of 0 as 0 not null', () => {
    const error = mapError(
      json(
        429,
        { message: 'slow down' },
        {
          'Retry-After': '0',
        },
      ),
    ) as RateLimitError
    expect(error.retryAfter).toBe(0)
  })

  it('treats non-numeric rate limit headers as null', () => {
    const error = mapError(
      json(
        429,
        { message: 'slow down' },
        {
          'X-RateLimit-Limit': 'unlimited',
        },
      ),
    ) as RateLimitError
    expect(error.limit).toBeNull()
  })

  it('reads the code and the message nested in `error`', () => {
    const error = mapError(json(404, { error: { code: 'not_found', message: 'Not found.' } }))
    expect(error).toBeInstanceOf(NotFoundError)
    expect(error.errorCode).toBe('not_found')
    expect(error.message).toBe('Not found.')

    const top = mapError(json(422, { code: 'TOP', message: 'top', error: { code: 'in', message: 'in' } }))
    expect([top.errorCode, top.message]).toEqual(['TOP', 'top'])
    expect(mapError(json(400, { error: true })).message).toBe('Unexpected API error')
  })
})
