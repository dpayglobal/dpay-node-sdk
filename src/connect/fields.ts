import { isPhpInt } from '../internal/php.js'
import { Money } from '../money.js'
import { record } from '../payment/models.js'
import { objectCurrency } from '../webhook/objects.js'

/*
 * Readers of Connect responses. A field of an unexpected type reads as if it were missing, so a change of the API does
 * not break the whole model; `raw` always has the original.
 */

export type Data = Record<string, unknown>

export function int(data: Data, key: string): number {
  return intOrNull(data, key) ?? 0
}

export function intOrNull(data: Data, key: string): number | null {
  const value = data[key]
  return isPhpInt(value) ? (value as number) : null
}

/** True only for the JSON value `true`. */
export function bool(data: Data, key: string): boolean {
  return data[key] === true
}

export function objects<T>(data: Data, key: string, parse: (item: Data) => T): readonly T[] {
  const list = data[key]
  if (!Array.isArray(list)) return Object.freeze([])
  return Object.freeze(list.filter((item): item is Data => record(item) !== null).map((item) => parse(item)))
}

export function objectOrNull<T>(data: Data, key: string, parse: (item: Data) => T): T | null {
  const value = record(data[key])
  return value === null ? null : parse(value)
}

/** Amount sent as a JSON number in major units, in the `currency` of the same object; 0 when missing. */
export function decimalMoney(data: Data, key: string): Money {
  const currency = objectCurrency(data)
  return Money.tryFromApiNumber(data[key], currency) ?? Money.of(0, currency)
}

/**
 * Decimal amount in major units, as a string. The API sends a string, but a JSON number is accepted too and written
 * with 2 decimal places. `0.00` when missing.
 */
export function decimalString(data: Data, key: string): string {
  const value = data[key]
  if (typeof value === 'number') return value.toFixed(2)
  return typeof value === 'string' && value !== '' ? value : '0.00'
}
