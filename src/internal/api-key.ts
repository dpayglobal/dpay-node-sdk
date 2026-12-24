import { inspect } from 'node:util'
import { DPayValueError, TransportError } from '../errors.js'

const PATTERN = /^dp_(live|test)_[0-9A-Za-z]{36}$/
const MAX_CAUSES = 5

export const REDACTED = '[redacted]'

/**
 * Partner API key of `ConnectClient`. The value is in a `#private` field, so `util.inspect()`, `JSON.stringify()` and
 * serializers of error trackers do not see it.
 */
export class ApiKey {
  readonly #value: string

  constructor(value: unknown) {
    if (typeof value !== 'string' || !PATTERN.test(value)) {
      throw new DPayValueError(
        'Option "apiKey" is required and must be a dpay Connect API key (dp_live_... or dp_test_..., 44 characters)',
      )
    }
    this.#value = value
  }

  /**
   * Adds `Authorization` as an enumerable getter: `fetch`, a spread and `Object.entries()` read the key, while
   * `util.inspect()` shows only `[Getter]` and `JSON.stringify()` a redacted value.
   */
  authorize(headers: Record<string, string>): void {
    Object.defineProperty(headers, 'Authorization', { enumerable: true, get: () => `Bearer ${this.#value}` })
    Object.defineProperty(headers, 'toJSON', { value: () => ({ ...headers, Authorization: REDACTED }) })
  }

  /**
   * The error itself when the key is nowhere in it (also in its causes and their properties), otherwise a
   * `TransportError` whose causes keep only the name, message, code and stack.
   */
  withoutKey(error: Error): Error {
    if (!this.isIn(error)) return error
    return new TransportError(this.mask(error.message), { cause: this.safeCopy(error.cause, MAX_CAUSES) })
  }

  private isIn(value: unknown): boolean {
    try {
      const options = { depth: null, showHidden: true, getters: true, customInspect: false }
      return inspect(value, { ...options, maxArrayLength: null, maxStringLength: null }).includes(this.#value)
    } catch {
      return true
    }
  }

  private safeCopy(error: unknown, depth: number): Error | undefined {
    if (error === undefined || error === null || depth === 0) return undefined
    const source = (typeof error === 'object' ? error : { message: String(error) }) as Partial<
      Record<'name' | 'message' | 'code' | 'stack' | 'cause', unknown>
    >
    const cause = this.safeCopy(source.cause, depth - 1)
    const message = typeof source.message === 'string' ? source.message : 'HTTP client error'
    const copy: Error & { code?: string | number } = new Error(
      this.mask(message),
      cause === undefined ? undefined : { cause },
    )
    if (typeof source.name === 'string') copy.name = this.mask(source.name)
    if (typeof source.stack === 'string') copy.stack = this.mask(source.stack)
    if (typeof source.code === 'string') copy.code = this.mask(source.code)
    else if (typeof source.code === 'number') copy.code = source.code
    return copy
  }

  private mask(text: string): string {
    return text.replaceAll(this.#value, REDACTED)
  }
}
