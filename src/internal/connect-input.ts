import { Currency } from '../currency.js'
import { DPayValueError } from '../errors.js'
import type { Money } from '../money.js'
import { record } from '../payment/models.js'
import { phpTrim } from './php.js'

/*
 * Local checks of Connect arguments - only those where the API would answer misleadingly or not at all. Everything
 * else is validated by the API.
 */

const SEGMENT = /^[A-Za-z0-9._-]+$/
const MAX_NEW_REF_LENGTH = 128
const REGISTRATION_KEY = /^[\x20-\x7E]{1,190}$/
const OPERATION_KEY = /^[A-Za-z0-9_.:-]{1,100}$/

/** Data named by the API fields and sent as given. */
export function dataObject(data: unknown): Record<string, unknown> {
  const object = record(data)
  if (object === null) throw new DPayValueError('data must be an object')
  return object
}

/** A value placed in the URL path. `.` and `..` are rejected, because URL normalisation would remove them. */
export function pathSegment(value: unknown, field: string): string {
  if (typeof value !== 'string' || !SEGMENT.test(value) || value === '.' || value === '..') {
    throw new DPayValueError(
      `${field} must be a non-empty string and contain only letters, digits, ".", "_" and "-"`,
    )
  }
  return value
}

/** Reference of an existing seller. */
export function sellerRef(ref: unknown): string {
  return pathSegment(ref, 'ref')
}

/**
 * Reference of a new seller. The API accepts other characters when an onboarding is created, but cannot find such a
 * seller later.
 */
export function assertNewRef(ref: unknown): void {
  if (pathSegment(ref, 'partner_external_ref').length > MAX_NEW_REF_LENGTH) {
    throw new DPayValueError(`partner_external_ref must be at most ${MAX_NEW_REF_LENGTH} characters`)
  }
}

export function pathId(id: unknown): string {
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) {
    throw new DPayValueError('id must be a positive integer')
  }
  return String(id)
}

/**
 * Idempotency key of a payment registration: 1-190 printable ASCII characters, spaces around it removed as the API
 * removes them.
 */
export function registrationKey(key: unknown): string {
  const trimmed = typeof key === 'string' ? phpTrim(key) : ''
  if (!REGISTRATION_KEY.test(trimmed)) {
    throw new DPayValueError('Idempotency key must be 1-190 printable ASCII characters')
  }
  return trimmed
}

/** Idempotency key of a refund or a payout. */
export function operationKey(key: unknown): string {
  if (typeof key !== 'string' || !OPERATION_KEY.test(key)) {
    throw new DPayValueError(
      'Idempotency key must be 1-100 characters: letters, digits, "_", ".", ":" and "-"',
    )
  }
  return key
}

export function assertPln(amount: Money, field: string): Money {
  if (amount.currency !== Currency.PLN) {
    throw new DPayValueError(`${field} must be in PLN - dpay Connect supports no other currency`)
  }
  return amount
}
